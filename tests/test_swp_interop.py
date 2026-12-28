"""Run both directions against the independently installed, unmodified reference SDK."""

import asyncio
import json
import os
from pathlib import Path

import pytest
from star_gateway import listen, router_app
from star_world_protocol import Credential, Event, Router, SWPClient, Tool

ROOT = Path(__file__).resolve().parents[1]
SDK = Path(os.getenv("SWP_REFERENCE_PYTHON", "")).absolute()
pytestmark = pytest.mark.skipif(
    not SDK.is_file(),
    reason="set SWP_REFERENCE_PYTHON to an independent swp-websocket installation",
)

point = {
    "type": "object",
    "required": ["n"],
    "properties": {"n": {"type": "integer"}},
    "additionalProperties": False,
}


def change(direction):
    return {
        "name": "score.changed",
        "revision": "1",
        "description": "New score",
        "direction": direction,
        "schema": point,
    }


async def spawn(*args):
    return await asyncio.create_subprocess_exec(
        str(SDK),
        "-I",
        "-B",
        str(ROOT / "tests/interop/reference_ws.py"),
        *args,
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )


async def test_reference_reader_new_router_and_tool():
    invocations = []

    async def handler(ctx, params):
        invocations.append(ctx.id)
        await ctx.accepted("scoring")
        await ctx.running(params)
        await provider.emit_event(ctx.sender, "score.changed", "1", {"n": 4}, refs=[ctx.id])
        return {"n": 4}

    router = Router(
        [
            Credential("reader", "read-only", frozenset(["judge"])),
            Credential("judge", "issuer", frozenset(["reader"])),
        ]
    )
    spec = dict(
        name="score",
        revision="1",
        description="Score",
        input_schema=point,
        output_schema=point,
        update={"mode": "snapshot", "schema": point},
    )
    async with asyncio.timeout(18), listen(router_app(router), 0) as port:
        url = f"ws://127.0.0.1:{port}/swp"
        async with SWPClient(
            url,
            identity="judge",
            token="issuer",
            tools=[Tool(spec, handler)],
            events=[Event(change("emits"))],
        ) as provider:
            child = await spawn(url)
            stdout, stderr = await child.communicate()
            assert child.returncode == 0, stderr.decode()
            catalog, tool, event, histories, notice = json.loads(stdout)
            assert invocations == ["turn-1"]
            assert histories[0] == histories[1]
            assert [o["status"] for o in histories[0]] == ["accepted", "running", "completed"]
            assert tool == spec and catalog["tools"] == [spec] and event == change("emits")
            assert notice["payload"]["content"]["refs"] == ["turn-1"]


async def test_new_reader_reference_router_and_tool():
    child = await spawn()
    try:
        async with asyncio.timeout(15):
            url = (await child.stdout.readline()).decode().strip()
            assert url, (await child.stderr.read()).decode()
            async with SWPClient(
                url,
                identity="reader",
                token="read-only",
                events=[Event(change("emits")), Event(change("accepts"))],
            ) as reader:
                catalog = await reader.list_capabilities("judge")
                assert len(catalog["tools"]) == 1
                history = []
                for _ in range(2):
                    call = await reader.start_action(
                        "judge", "score", "1", "increment", {"n": 3}, action_id="turn-1"
                    )
                    history.append([o async for o in call])
                assert history[0] == history[1]
                assert [o["sequence"] for o in history[0]] == [0, 1, 2]
                assert history[0][-1]["data"] == {"n": 4}
                await reader.emit_event("judge", "score.changed", "1", {"n": 8}, refs=["turn-1"])
                assert (await reader.next_event()).content["data"] == {"n": 9}
                notice = json.loads(await child.stdout.readline())
                assert notice["payload"]["content"]["data"] == {"n": 8}
    finally:
        if child.returncode is None:
            child.stdin.close()
            try:
                async with asyncio.timeout(1):
                    await child.wait()
            except TimeoutError:
                child.terminate()
                await child.wait()
        assert child.returncode == 0, (await child.stderr.read()).decode()


async def test_reference_player_visits_actual_harbor(tmp_path):
    from contextlib import suppress

    from aiohttp import ClientSession
    from star_harbor.network import network
    from star_harbor.society import Society
    from star_model import Echo, Model

    world = Society(tmp_path, Model(Echo()), 0, 3)
    try:
        async with network(tmp_path, society=world) as url, ClientSession() as http:
            task = asyncio.create_task(world.run(url))
            try:
                endpoint = url.replace("ws:", "http:").removesuffix("/swp")
                async with http.post(
                    endpoint + "/api/session", json={"channel": "game"}
                ) as response:
                    ticket = await response.read()
                child = await spawn("visit", url)
                out, err = await child.communicate(ticket + b"\n")
                assert child.returncode == 0, err.decode()
                assert json.loads(out) == {"ship": "星渡号", "online": 1}
            finally:
                task.cancel()
                with suppress(asyncio.CancelledError):
                    await task
    finally:
        world.close()


@pytest.mark.parametrize("encoding", ["json1", "pb1"])
async def test_reference_quic_client_dialogue(tmp_path, encoding):
    from star_world_protocol.quic import (
        Client,
        Membership,
        ServerTLS,
        Target,
        local_certificate,
    )
    from star_world_protocol.quic import (
        listen as serve_quic,
    )

    cert, key = local_certificate(tmp_path)
    router = Router(
        [
            Credential("world", "w", frozenset(["external"])),
            Credential("external", "ext-token", frozenset(["world"])),
        ]
    )
    tool = dict(
        name="inspect",
        revision="1",
        description="Inspect the harbor",
        input_schema={"type": "object", "additionalProperties": False},
    )

    async def handler(ctx, _):
        await ctx.accepted("checking")
        return {"text": "clear"}

    from star_world_protocol.quic import Collector, ObservationGrant, Observer

    sources = frozenset(["test-run"])
    collector = Collector(
        [
            ObservationGrant(
                "external",
                "observing",
                read=sources,
                write=sources,
                snapshots=frozenset({"ranger.1"}),
            ),
            ObservationGrant("ranger", "test-runtime", runtimes=frozenset({"ranger.1"})),
        ],
        encoding=encoding,
    )
    async with (
        serve_quic(router, "127.0.0.1", 0, tls=ServerTLS(cert, key), encoding=encoding) as port,
        collector.listen("127.0.0.1", 0, ServerTLS(cert, key)) as observation_port,
        Observer(
            Target("127.0.0.1", observation_port, cert),
            identity="ranger",
            token="test-runtime",
            encoding=encoding,
            runtimes={"ranger.1": lambda: "walking"},
        ),
    ):
        endpoint = Target("127.0.0.1", port, ca_file=cert, server_name="localhost")
        membership = Membership("Star Space")
        async with Client(
            endpoint,
            identity="world",
            role="world",
            token="w",
            membership=membership,
            encoding=encoding,
            tools=[Tool(tool, handler)],
        ):
            process = await asyncio.create_subprocess_exec(
                str(SDK),
                "-I",
                "-B",
                str(ROOT / "tests/interop/reference_quic.py"),
                str(port),
                str(cert),
                str(observation_port),
                encoding,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
            stdout, stderr = await process.communicate()
            assert process.returncode == 0, stderr.decode()
            title, names, hist = json.loads(stdout)
            assert title == "Star Space" and names == ["inspect"] and not membership.members
            assert [o["status"] for o in hist] == ["accepted", "completed"]
            assert hist[-1]["data"] == {"text": "clear"}
            assert [o["sequence"] for o in hist] == [0, 1]
            assert all(o["refs"] == ["one"] for o in hist)


async def test_quic_sdk_calls_reference_world(tmp_path):
    from star_world_protocol.quic import (
        Client,
        ServerTLS,
        Target,
        local_certificate,
    )
    from star_world_protocol.quic import (
        listen as serve_quic,
    )

    cert, key = local_certificate(tmp_path)
    router = Router(
        [
            Credential("island", "isle", frozenset(["navigator"])),
            Credential("navigator", "nav", frozenset(["island"])),
        ]
    )
    async with serve_quic(router, "127.0.0.1", 0, tls=ServerTLS(cert, key)) as port:
        endpoint = Target("127.0.0.1", port, ca_file=cert, server_name="localhost")
        child = await asyncio.create_subprocess_exec(
            str(SDK),
            "-I",
            "-B",
            str(ROOT / "tests/interop/reference_world.py"),
            str(port),
            str(cert),
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        try:
            async with (
                asyncio.timeout(12),
                Client(endpoint, identity="navigator", token="nav") as client,
            ):
                assert (await child.stdout.readline()).strip() == b"ready"
                await client.join("island")
                catalog = await client.list_capabilities("island")
                assert "tide" in {c["name"] for c in catalog["tools"]}
                outcome = await client.call("island", "tide", "2", "Check tide", {})
                assert outcome["status"] == "completed" and outcome["data"] == {"text": "high tide"}
                await client.leave("island")
        finally:
            child.stdin.close()
            _, err = await child.communicate()
            assert child.returncode == 0, err.decode()


@pytest.mark.parametrize("encoding", ["json1", "pb1"])
async def test_original_connector_reaches_playable_island_and_shares_movement(
    tmp_path, monkeypatch, encoding
):
    from contextlib import closing

    from aiohttp import ClientSession, CookieJar
    from star_game import Player
    from star_harbor.network import connected, network
    from star_harbor.society import Society
    from star_model import Echo, Model

    from tests.harbor_session import join

    peers = tmp_path / "admission.toml"
    peers.write_text(
        """[[peer]]
identity="island.visitor"
role="agent"
binding="quic"
targets=["world"]
token_env="SWP_TEST_GUEST"
"""
    )
    monkeypatch.setenv("SWP_TEST_GUEST", "short-lived-visitor")
    with closing(Society(tmp_path, Model(Echo()), 0, 20, peers=peers)) as app:
        async with (
            asyncio.timeout(25),
            network(tmp_path, society=app, quic_port=0, quic_encoding=encoding) as url,
            connected(app, url),
            ClientSession(cookie_jar=CookieJar(unsafe=True)) as http,
            await join(url, http) as human,
        ):
            browser = Player(human)
            await browser.join("访客")
            target = app.peers.quic_target
            child = await asyncio.create_subprocess_exec(
                str(SDK),
                "-I",
                "-B",
                str(ROOT / "tests/interop/reference_island.py"),
                str(target.port),
                str(target.ca_file),
                encoding,
                stdin=asyncio.subprocess.PIPE,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
            try:
                packet = await child.stdout.readline()
                if not packet:
                    pytest.fail((await child.stderr.read()).decode())
                owner, path = json.loads(packet)
                island = await browser.look()
                agent = next(a for a in island.actors if a.id == owner)
                assert agent.role == "agent" and agent.name == "水手"
                assert agent.route.model_dump(mode="json") == path
            finally:
                child.stdin.close()
                try:
                    async with asyncio.timeout(5):
                        _, errors = await child.communicate()
                except TimeoutError:
                    child.kill()
                    await child.wait()
                    raise
            assert child.returncode == 0, errors.decode()
            assert owner not in {actor.id for actor in (await browser.look()).actors}
