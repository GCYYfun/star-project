"""Four real terminals plus a role client exercising the World and Agent boundaries."""

import asyncio
import os
import signal
import sys
from contextlib import asynccontextmanager
from pathlib import Path
from unittest.mock import patch

import pytest
from star_world_protocol import ActionError, AgentClient, HumanClient, RemoteError

from examples.swp import demo_common as demo

ROOT = Path(__file__).resolve().parents[1]


@asynccontextmanager
async def terminal(script: str):
    proc = await asyncio.create_subprocess_exec(
        sys.executable,
        "-B",
        ROOT / "examples" / "swp" / f"{script}_demo.py",
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.STDOUT,
    )
    try:
        yield proc
    finally:
        if proc.returncode is None:
            proc.send_signal(signal.SIGINT if os.name == "posix" else signal.SIGTERM)
            try:
                async with asyncio.timeout(4):
                    await proc.wait()
            except TimeoutError:
                proc.kill()
                await proc.wait()
                raise


async def read(proc, *expected: str) -> str:
    """Events and tool results can arrive in either order."""
    output = ""
    async with asyncio.timeout(12):
        while not all(fragment in output for fragment in expected):
            line = await proc.stdout.readline()
            assert line, (expected, output)
            output += line.decode()
    return output


async def command(proc, text: str, *expected: str) -> str:
    proc.stdin.write(f"{text}\n".encode())
    await proc.stdin.drain()
    return await read(proc, *expected)


@pytest.fixture
async def world(tmp_path, monkeypatch):
    monkeypatch.setenv("SWP_DEMO_DIR", str(tmp_path))
    monkeypatch.setenv("SWP_DEMO_PORT", "0")
    monkeypatch.setattr(demo, "HOME", tmp_path)
    async with terminal("hub") as hub:
        await read(hub, "QUIC 0.4 json1")
        async with terminal("world_client") as island:
            await read(island, "World 就绪")
            await read(hub, "world 已连接")
            yield island


async def test_terminal_walk_and_talk(world):
    async with terminal("agent_client") as agent:
        await read(agent, "system.join", "capability.watch", "双向协商完成", "Agent 就绪")
        await read(world, "World → agent", "guide.reply")
        async with terminal("human_client") as human:
            await read(human, "system.join", "capability.watch", "双向协商完成", "海雾很浓")
            await read(world, "World → human", "beacon.changed (accepts)")
            # Reopening while out of range must not make dialogue discoverable.
            await command(agent, "reply off", "−guide.reply")
            await read(world, "−guide.reply", "已核对 agent 的目录 · 目录更新 → 无人")
            await command(agent, "reply on", "+guide.reply")
            await read(world, "+guide.reply", "已核对 agent 的目录 · 目录更新 → 无人")
            await command(human, "agent 你好", "[查询失败] capability_not_found")
            assert "→ agent\n" in await command(world, "light 3", "亮度 3 →")
            await read(agent, "beacon.changed  亮度 3")
            far = await command(human, "world move 4", "灯塔的轮廓", "+beacon.locate")
            assert "亮度" not in far and "Agent" not in far
            assert "beacon.locate" in far and "world.say" not in far
            location = await command(human, "world locate", "距离 4 格")
            assert "亮度" not in location

            near = await command(
                human, "world move 2", "信标亮度 3", "附近有 Agent", "+beacon.changed"
            )
            assert "world.say" in near and "+beacon.changed" in near
            assert "[事件]" not in near  # No catch-up delivery of the hidden event.
            await command(human, "agent 你好", "你好，我是灯塔向导")
            await command(human, "agent 请帮我点亮信标", "信标已点亮", "beacon.changed  亮度 8")
            await read(agent, "beacon.changed  亮度 8")
            await read(world, "允许交谈", "亮度 8 → agent, human")
            await command(human, "world inspect", "信标亮度 8 · 版本 2")

            await command(human, "world move 3", "灯塔的轮廓")
            await command(human, "agent 你好", "[rejected]")
            assert "→ agent\n" in await command(world, "light 7", "亮度 7 →")
            await read(agent, "beacon.changed  亮度 7")
            assert "亮度" not in await command(human, "world inspect", "灯塔的轮廓")
            await command(human, "world move 4", "灯塔的轮廓")
            await command(agent, "world move 2", "附近有 Human")
            assert "capability.watch" not in await read(human, "+world.say")
            await command(human, "agent 你好", "你好，我是灯塔向导")
            await command(agent, "reply off", "−guide.reply")
            await read(world, "−guide.reply", "−world.say")
            await read(human, "−world.say")
            await command(agent, "reply off", "无变化")
            await command(human, "agent 你好", "[rejected] 向导暂停回复")
            await command(agent, "reply on", "+guide.reply")
            await read(world, "+guide.reply", "+world.say")
            await read(human, "+world.say")
            await command(human, "agent 你好", "你好，我是灯塔向导")
            await command(agent, "world move 0", "[World] x=0")
            await read(human, "−world.say")
            await command(agent, "world move 2", "附近有 Human")
            await read(human, "+world.say")
            await command(agent, "quit", "system.leave")
            await read(human, "−world.say")
            await command(human, "quit", "system.leave")
            await read(world, "human system.leave")
            assert await asyncio.wait_for(human.wait(), 5) == 0


async def test_world_requires_reverse_discovery(world):
    async with demo.connect(HumanClient) as human:
        await human.join(demo.WORLD)
        with pytest.raises(ActionError, match="unsupported_subscription"):
            await demo.NEGOTIATE.invoke(
                human,
                demo.WORLD,
                demo.Negotiate(follow=[demo.Ref(name="beacon.changed", revision="2")]),
                intent="join",
            )
        with pytest.raises(ActionError, match="beacon.changed_required"):
            await demo.NEGOTIATE.invoke(human, demo.WORLD, demo.SUBSCRIPTION, intent="join")
        with pytest.raises(ActionError, match="negotiation_required"):
            await demo.INSPECT.invoke(human, demo.WORLD, demo.Inspect(), intent="look")
        await human.leave(demo.WORLD)
    async with demo.connect(AgentClient, events=[demo.beacon.CHANGED.accepts()]) as agent:
        await agent.join(demo.WORLD)
        with pytest.raises(ActionError, match="guide_reply_required"):
            await demo.NEGOTIATE.invoke(agent, demo.WORLD, demo.SUBSCRIPTION, intent="join")
        await agent.leave(demo.WORLD)


async def test_world_controls_conversation_and_membership(world):
    async with terminal("agent_client") as agent:
        await read(agent, "Agent 就绪")
        directory = demo.Directory()
        human = demo.connect(HumanClient, events=directory.events)
        async with demo.visit(human, directory):
            # The Hub routes this request. The Agent will only accept a World relay.
            with pytest.raises(ActionError, match="world_only"):
                await demo.REPLY.invoke(human, demo.AGENT, demo.Reply(text="你好"), intent="talk")
            await demo.MOVE.invoke(human, demo.WORLD, demo.Move(x=1), intent="walk")
            await human.list_capabilities(
                demo.WORLD
            )  # Pin the old schema even if delivery is delayed.
            with pytest.raises(RemoteError, match="capability_not_found"):
                await human.get_capability(demo.WORLD, "tool", "beacon.light", "1")
            # A visitor with an out-of-band copy of the schema still cannot operate the light.
            with (
                patch.object(human, "discover", return_value=demo.beacon.LIGHT.spec()),
                pytest.raises(ActionError, match="operator_required"),
            ):
                await demo.beacon.LIGHT.invoke(
                    human, demo.WORLD, demo.beacon.Light(level=8), intent="write"
                )
            await human.leave(demo.WORLD)
            assert await human.list_capabilities(demo.WORLD) == {"tools": [], "events": []}
            await human.join(demo.WORLD)
            with pytest.raises(ActionError, match="negotiation_required"):
                await demo.SAY.invoke(human, demo.WORLD, demo.Say(text="你好"), intent="talk")
            await directory.sync(human)
            view = await demo.INSPECT.invoke(human, demo.WORLD, demo.Inspect(), intent="look")
            assert "海雾" in view.text


async def test_visibility_is_current_even_without_client_refresh(world):
    events = [demo.beacon.CHANGED.accepts()]
    async with demo.connect(HumanClient, events=events) as human:
        assert await human.list_capabilities(demo.WORLD) == {"tools": [], "events": []}
        human.info = {"type": "agent"}  # Self-declared type cannot grant the guide's role.
        await human.join(demo.WORLD)
        notices = asyncio.Queue()

        def receive(_, view, delta):
            notices.put_nowait(delta)

        await human.watch_capabilities(demo.WORLD, receive)
        updates_only = demo.Negotiate(follow=[])
        agreed = await demo.NEGOTIATE.invoke(human, demo.WORLD, updates_only, intent="join")
        assert agreed.events == []

        async def walk(x):
            await demo.MOVE.invoke(human, demo.WORLD, demo.Move(x=x), intent="walk")
            return await asyncio.wait_for(notices.get(), 3)

        async def event_contract():
            return await human.get_capability(
                demo.WORLD, "event", "beacon.changed", "1", direction="emits"
            )

        delta = await walk(2)
        assert delta["added"]["events"] == [demo.beacon.CHANGED.spec("emits")]
        assert await event_contract() == demo.beacon.CHANGED.spec("emits")
        catalog = await human.list_capabilities(demo.WORLD)
        assert demo.SAY.spec() not in catalog["tools"]  # No negotiated Agent.
        assert demo.beacon.LIGHT.spec() not in catalog["tools"]
        assert "→ 无人" in await command(world, "light 1", "亮度 1 →")
        # Changing interest explicitly is separate from a movement.
        agreed = await demo.NEGOTIATE.invoke(human, demo.WORLD, demo.SUBSCRIPTION, intent="follow")
        assert agreed.events == demo.SUBSCRIPTION.follow
        assert "→ human" in await command(world, "light 2", "亮度 2 →")
        assert (await asyncio.wait_for(human.next_event(), 3)).content["data"]["level"] == 2
        assert (await walk(3))["removed"]["events"] == [
            dict(**demo.BEACON_REF.model_dump(), direction="emits")
        ]
        with pytest.raises(RemoteError, match="capability_not_found"):
            await event_contract()
        assert "→ 无人" in await command(world, "light 3", "亮度 3 →")
        await walk(2)
        assert "→ human" in await command(world, "light 4", "亮度 4 →")
        assert (await asyncio.wait_for(human.next_event(), 3)).content["data"]["level"] == 4
        await walk(5)
        with pytest.raises(ActionError, match="lighthouse_not_visible"):
            await demo.LOCATE.invoke(human, demo.WORLD, demo.Locate(), intent="locate")
        with pytest.raises(RemoteError, match="capability_not_found"):
            await human.get_capability(demo.WORLD, "tool", "beacon.locate", "1")
        await human.leave(demo.WORLD)


async def test_delta_gap_refreshes_once_and_old_or_spoofed_updates_are_ignored(world):
    from dataclasses import replace

    async with demo.connect(HumanClient, events=[demo.beacon.CHANGED.accepts()]) as peer:
        await peer.join(demo.WORLD)
        notices = asyncio.Queue()
        first = await peer.watch_capabilities(
            demo.WORLD, lambda _, view, delta: notices.put_nowait((view, delta))
        )
        await demo.NEGOTIATE.invoke(peer, demo.WORLD, demo.SUBSCRIPTION, intent="join")
        # Drop one actual delivery after wire validation and present the later one twice.
        incoming = asyncio.Queue()
        dispatch = peer.dispatch

        async def capture(p):
            if p.verb == "changed":
                incoming.put_nowait(p)
            else:
                await dispatch(p)

        with patch.object(peer, "dispatch", capture):
            for x in [4, 2]:
                await demo.MOVE.invoke(peer, demo.WORLD, demo.Move(x=x), intent="walk")
            early = await asyncio.wait_for(incoming.get(), 3)
            newer = await asyncio.wait_for(incoming.get(), 3)
        await dispatch(replace(early, sender=demo.AGENT))
        assert peer.watched_capabilities(demo.WORLD) == first
        with patch.object(peer, "_capability_request", wraps=peer._capability_request) as fetch:
            await dispatch(newer)
            await dispatch(newer)
            view, change = await asyncio.wait_for(notices.get(), 3)
            assert change is None and view["watch_id"] != first["watch_id"] and view["version"] == 0
            assert demo.beacon.CHANGED.spec("emits") in view["events"]
            await dispatch(early)
            await dispatch(newer)
            fetch.assert_awaited_once_with(demo.WORLD, "watch", {"watch_id": view["watch_id"]})
        assert {k: view[k] for k in ("tools", "events")} == await peer.list_capabilities(demo.WORLD)
        assert notices.empty()
        await peer.leave(demo.WORLD)
        assert peer.watched_capabilities(demo.WORLD) is None
