"""The web viewer controls the same four processes as the manual QUIC demo."""

import asyncio
import json

import pytest
from aiohttp import WSServerHandshakeError
from aiohttp.test_utils import TestClient, TestServer

from examples.swp.web_demo import STEPS, Demo, application


async def operate(socket, **request):
    await socket.send_json(request or {"action": "next"})
    async with asyncio.timeout(18):
        frame = (await socket.receive_json())["frame"]
        lines = []
        while True:
            message = await socket.receive_json()
            if message.get("done"):
                frame["packets"] = message["packets"]
                frame["paths"] = message["paths"]
                frame["checks"] = message["checks"]
                for packet, path in zip(frame["packets"], frame["paths"], strict=True):
                    endpoints = [packet["sender"], packet["recipient"]]
                    if "router" not in endpoints:
                        endpoints.insert(1, "router")
                    assert path == endpoints
                return frame, lines
            lines.append(message["line"])


def check_negotiation(packets, role, x):
    connect, version, join, intro, query, catalog, offer, reverse, client, answer = packets[:10]
    assert connect["payload"]["content"]["input"] == {
        "client": {"type": role},
        "versions": ["0.4+watch1", "0.4"],
    }
    assert join["payload"]["content"]["input"] == {"client": {"type": role}}
    assert intro["payload"]["content"]["output"] == {"introduction": "欢迎来到雾岛。"}
    for request, response, name in [
        (connect, version, "connect"),
        (join, intro, "join"),
        (query, catalog, "watch"),
        (reverse, client, "watch"),
    ]:
        assert request["payload"]["content"]["method"] == name
        assert request["payload"]["type"] == "request" and response["payload"]["type"] == "response"
        assert request["sender"] == response["recipient"]
        assert request["recipient"] == response["sender"]
        assert request["type"] == response["type"]
        assert (
            request["payload"]["content"]["request_id"]
            == response["payload"]["content"]["request_id"]
        )
    assert (query["sender"], query["recipient"]) == (role, "world")
    assert (reverse["sender"], reverse["recipient"]) == ("world", role)
    world = catalog["payload"]["content"]["output"]
    visitor = client["payload"]["content"]["output"]
    tools = ["world.negotiate"] + (
        ["world.move", "beacon.light"] if role == "agent" else ["world.inspect", "world.move"]
    )
    assert [t["name"] for t in world["tools"]] == tools
    assert world["tools"][0]["revision"] == "4"
    for req, out in [(query, world), (reverse, visitor)]:
        assert req["payload"]["content"]["input"]["watch_id"] == out["watch_id"]
        assert out["version"] == 0
    assert world["watch_id"] != visitor["watch_id"]
    follow = [{"name": name, "revision": "1"} for name in ["beacon.changed"]]
    current = follow if role == "agent" else []
    assert [(e["name"], e["direction"]) for e in world["events"]] == [
        (e["name"], "emits") for e in current
    ]
    assert [(e["name"], e["direction"]) for e in visitor["events"]] == [
        (e["name"], "accepts") for e in follow
    ]
    assert [t["name"] for t in visitor["tools"]] == (["guide.reply"] if role == "agent" else [])
    action = offer["payload"]["content"]
    result = answer["payload"]["content"]
    assert action["name"] == "world.negotiate" and "revision" not in action
    assert action["params"] == {"follow": follow}
    assert result["refs"] == [action["action_id"]]
    assert result["data"] == {"events": current, "x": x}


def check_move(frame, mover, recipient, x, version, added, removed):
    packets = frame["packets"]
    # No discovery, subscription exchanges, or hidden full catalogs in the movement.
    assert len(packets) == (3 if recipient else 2)
    move = packets[0]
    assert move["payload"]["content"]["params"]["x"] == x
    assert move["sender"] == mover and move["payload"]["content"]["name"] == "world.move"
    result = next(p for p in packets if p["payload"]["type"] == "outcome")
    assert result["recipient"] == mover
    assert result["payload"]["content"]["refs"] == [move["payload"]["content"]["action_id"]]
    if not recipient:
        assert not frame["checks"]
        return
    update = next(p for p in packets if p["payload"]["type"] == "changed")
    assert update["sender"] == "world" and update["recipient"] == recipient
    assert update["type"] == "capability"
    data = update["payload"]["content"]
    assert set(data) == {"watch_id", "base_version", "version", "added", "removed"}
    assert (data["base_version"], data["version"]) == (version - 1, version)
    for key, names in (("added", added), ("removed", removed)):
        items = data[key]["tools"] + data[key]["events"]
        assert [item["name"] for item in items] == names
        if key == "removed":
            assert all(set(item) == {"name", "revision"} for item in data[key]["tools"])
            assert all(item["direction"] == "emits" for item in data[key]["events"])
        else:
            assert all("input_schema" in item or "schema" in item for item in items)
    assert recipient in frame["checks"]


async def test_four_terminal_browser_session(monkeypatch):
    closed = asyncio.Event()
    original = Demo.close
    children = []

    async def cleanup(self):
        children.extend(self.processes.values())
        await original(self)
        closed.set()

    monkeypatch.setattr(Demo, "close", cleanup)
    async with TestClient(TestServer(application())) as client:
        page = await client.get("/")
        html = await page.text()
        assert "终端观察台" in html and "__DATA__" not in html
        assert "web_demo.py" not in html
        origin = str(client.make_url("/").origin())
        socket = await client.ws_connect("/session", origin=origin)
        frames = [await operate(socket) for _ in STEPS]
        assert [frame["role"] for frame, _ in frames[:4]] == ["hub", "world", "agent", "human"]
        assert "token" not in json.dumps(frames)
        check_negotiation(frames[2][0]["packets"], "agent", 0)
        check_negotiation(frames[3][0]["packets"], "human", 6)
        check_move(frames[6][0], "human", "human", 4, 1, ["beacon.locate"], [])
        check_move(frames[7][0], "human", "human", 2, 2, ["world.say", "beacon.changed"], [])
        check_move(frames[11][0], "human", "human", 3, 3, [], ["world.say", "beacon.changed"])
        check_move(frames[14][0], "human", None, 4, 3, [], [])
        check_move(frames[15][0], "agent", "human", 2, 4, ["world.say"], [])
        check_move(frames[21][0], "agent", "human", 0, 7, [], ["world.say"])
        guide = frames[2][0]["packets"][8]["payload"]["content"]["output"]
        human = frames[3][0]["packets"][5]["payload"]["content"]["output"]
        say = frames[15][0]["packets"][1]["payload"]["content"]["added"]["tools"][0]
        for i, group, v in [(17, "removed", 0), (19, "added", 1)]:
            pair = frames[i][0]["packets"]
            assert len(pair) == 2 and frames[i][0]["paths"] == [
                ["agent", "router", "world"],
                ["world", "router", "human"],
            ]
            for p, source, view, version, tool in [
                (pair[0], "agent", guide, v, guide["tools"][0]),
                (pair[1], "world", human, v + 4, say),
            ]:
                assert (
                    p["sender"] == source
                    and p["type"] == "capability"
                    and p["payload"]["type"] == "changed"
                )
                expected = {
                    "watch_id": view["watch_id"],
                    "base_version": version,
                    "version": version + 1,
                    "added": {"tools": [], "events": []},
                    "removed": {"tools": [], "events": []},
                }
                expected[group]["tools"] = [
                    tool if v else {"name": tool["name"], "revision": tool["revision"]}
                ]
                assert p["payload"]["content"] == expected
        attempt, rejection = frames[18][0]["packets"]
        assert attempt["payload"]["content"]["name"] == "world.say"
        assert rejection["payload"]["content"]["status"] == "rejected"
        assert "暂停" in rejection["payload"]["content"]["data"]["text"]
        assert any("你好，我是灯塔向导" in line for _, line in frames[20][1])
        assert any("你好，我是灯塔向导" in line for _, line in frames[16][1])
        assert not any(
            (p["type"] == "capability" and p["payload"]["type"] != "changed")
            or p["payload"]["content"].get("name") == "world.negotiate"
            for f, _ in frames[5:]
            for p in f["packets"]
        )
        initial, denied = frames[4][0]["packets"]
        assert initial["payload"]["content"]["method"] == "get"
        assert initial["payload"]["content"]["input"]["name"] == "world.say"
        assert denied["payload"]["content"]["error"]["code"] == "capability_not_found"
        stale, rejected = frames[12][0]["packets"]
        assert stale["payload"]["content"]["name"] == "world.say"
        assert rejected["payload"]["content"]["status"] == "rejected"
        for i, role in [(2, "agent"), (3, "human")]:
            for j, recipient in [(5, role), (8, "world")]:
                directory = frames[i][0]["packets"][j]["payload"]["content"]["output"]
                assert sorted(frames[i][0]["checks"][recipient]) == sorted(
                    [[e["name"], e["revision"], e["direction"]] for e in directory["events"]]
                    + [[t["name"], t["revision"]] for t in directory["tools"]]
                )
        assert frames[3][0]["packets"][10]["payload"]["content"]["name"] == "world.inspect"
        ids = [p["id"] for f, _ in frames for p in f["packets"]]
        assert len(set(ids)) == len(ids)
        assert [sum(len(path) - 1 for path in f["paths"]) for f, _ in frames[:4]] == [0, 2, 18, 22]
        for index in (2, 3):
            assert any("双向协商完成" in line for _, line in frames[index][1])
            assert any(
                role == "world" and "capability.watch" in line for role, line in frames[index][1]
            )
        for i, expected in [(5, {"agent"}), (9, {"human", "agent"}), (13, {"agent"})]:
            assert {role for role, text in frames[i][1] if text.startswith("[事件]")} == expected
            events = [p for p in frames[i][0]["packets"] if p["payload"]["type"] == "event"]
            assert {p["recipient"] for p in events} == expected
            assert all("revision" not in p["payload"]["content"] for p in events)
        assert any("guide.reply" in text for role, text in frames[9][1] if role == "hub")
        assert any("[rejected]" in text for _, text in frames[12][1])

        frame, _ = await operate(socket, role="human", command="world move 1")
        check_move(frame, "human", "human", 1, 8, ["world.say", "beacon.changed"], [])
        frame, lines = await operate(socket, role="world", command="light 9")
        assert frame["manual"]
        assert any("亮度 9 · 版本 4" in line for role, line in lines if role == "human")
        frame, _ = await operate(socket, role="agent", command="world move 4")
        changes = [p for p in frame["packets"] if p["payload"]["type"] == "changed"]
        assert {p["recipient"]: p["payload"]["content"]["removed"] for p in changes} == {
            "human": {"tools": [{"name": "world.say", "revision": "1"}], "events": []},
            "agent": {
                "tools": [],
                "events": [{"name": "beacon.changed", "revision": "1", "direction": "emits"}],
            },
        }
        frame, _ = await operate(socket, role="world", command="light 4")
        assert [p["recipient"] for p in frame["packets"]] == ["human"]
        for switch in ("off", "on"):
            frame, _ = await operate(socket, role="agent", command="beacon " + switch)
            [packet] = frame["packets"]
            assert packet["recipient"] == "world"
            assert (
                packet["payload"]["content"]["removed" if switch == "off" else "added"]["events"][
                    0
                ]["direction"]
                == "accepts"
            )
        frame, _ = await operate(socket, role="agent", command="reply on")
        assert frame["packets"] == []
        await socket.close()
        await asyncio.wait_for(closed.wait(), 10)
        assert len(children) == 4 and all(proc.returncode == 0 for proc in children)


async def test_only_local_example_commands():
    async with TestClient(TestServer(application())) as client:
        with pytest.raises(WSServerHandshakeError) as exc:
            await client.ws_connect("/session", origin="https://example.org")
        assert exc.value.status == 403
        socket = await client.ws_connect("/session", origin=str(client.make_url("/").origin()))
        for data in [None, {"role": "human", "command": "world inspect"}, {"action": "invalid"}]:
            await socket.send_json(data)
            assert "invalid" in await socket.receive_json()
        await socket.close()

    demo = Demo("unused")
    demo.count = 4
    for role, command in [
        ("hub", "light 5"),
        ("human", "quit"),
        ("world", "light 11"),
        ("human", "world inspect\nworld move 1"),
        ("human", None),
    ]:
        with pytest.raises(ValueError):
            demo.select({"role": role, "command": command})
    assert not demo.manual
