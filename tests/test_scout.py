"""Run a separately installed agent. A human observes its effects only through SWP."""

import asyncio
import json
import sys
from contextlib import closing
from pathlib import Path
from urllib.parse import urlsplit

import pytest
from aiohttp import ClientSession
from star_game import Player, api
from star_harbor.network import connected, network
from star_harbor.society import Society
from star_model import Echo, Model

from tests.harbor_session import join

EXAMPLES = Path(__file__).resolve().parents[1] / "examples"


@pytest.mark.parametrize("mode", ["ws", "quic", "pb1"])
@pytest.mark.parametrize("disconnect", [False, True])
async def test_external_scout_makes_its_own_choice_and_discovers_a_site(
    tmp_path, monkeypatch, mode, disconnect
):
    credential = "STAR_SCOUT_TOKEN"
    token = "temporary-scout-credential"
    monkeypatch.setenv(credential, token)
    config = tmp_path / "peers.toml"
    source = (EXAMPLES / "scout.toml").read_text()
    config.write_text(source.replace('"quic"', '"ws"') if mode == "ws" else source)
    client = tmp_path / "client"
    client.mkdir()
    # The client runs with neither a working-directory import nor a path to
    # the server's SQLite file. Only a credential and the public CA are passed.
    with closing(Society(tmp_path, Model(Echo()), 0, 12, peers=config)) as app:
        async with (
            asyncio.timeout(35),
            network(
                tmp_path,
                society=app,
                quic_port=None if mode == "ws" else 0,
                quic_encoding="pb1" if mode == "pb1" else "json1",
            ) as url,
            connected(app, url),
            ClientSession() as browser,
            await join(url, browser) as human,
        ):
            player = Player(human)
            await player.join("岸上的旅人")
            target = app.peers.quic_target
            port = target.port if target else urlsplit(url).port
            ca = ["--ca", str(target.ca_file)] if target else []
            process = await asyncio.create_subprocess_exec(
                sys.executable,
                "-I",
                "-B",
                str(EXAMPLES / "scout.py"),
                mode,
                "--port",
                str(port),
                "--limit",
                "1",
                *ca,
                cwd=client,
                env={credential: token},
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
            try:
                first = b""
                if disconnect:
                    first = await process.stdout.readline()
                    assert json.loads(first)["operation"] == "world.walk"
                    router = app.peers.quic_router if target else app.peers.router
                    assert "scout" in router.connected
                    await router.disconnect("scout")
                stdout, stderr = await process.communicate()
                assert process.returncode == 0, stderr.decode()
                stdout = first + stdout
            finally:
                if process.returncode is None:
                    process.kill()
                    await process.wait()
            rows = [json.loads(row) for row in stdout.splitlines()]
            assert [r["operation"] for r in rows] == ["world.walk", "world.use"]
            assert rows[0]["source"] == "policy" and rows[0]["choices"] == 3
            assert all(r["status"] == "completed" for r in rows)
            assert (client / "scout.sqlite").is_file()
            while True:
                event = await human.next_event()
                if event.sender != "world" or event.content["name"] != api.SCENE.name:
                    continue
                actors = api.SCENE.decode(event).actors
                scout = next((p for p in actors if p.name == "探路员"), None)
                if scout and scout.route.end > scout.route.start:
                    break
            assert scout.role == "agent"
            state = await player.sense()
            assert state.pack.found == []
            news = [fact for fact in state.scene.facts if fact.actor == scout.id]
            assert len(news) == 1
            assert news[0].text == rows[-1]["result"]
            site = next(site for site in state.scene.sites if site.id == news[0].site)
            assert site.nearby(scout.route.points[-1]) and site.discovery
