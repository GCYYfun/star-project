"""Star Game hosts one set of world rules via two explicitly selected SWP bindings."""

import asyncio
from contextlib import suppress

import pytest
from aiohttp import ClientSession
from star_game import api
from star_harbor.network import network
from star_harbor.society import Society
from star_model import Echo, Model
from star_world_protocol import DeliveryError, Event, SWPClient, quic


@pytest.mark.parametrize("encoding", list(quic.Encoding))
async def test_external_agent_and_browser_see_the_same_world(tmp_path, monkeypatch, encoding):
    config = tmp_path / "peers.toml"
    config.write_text("""[[peer]]
identity = "survey.ac"
role = "agent"
binding = "quic"
targets = ["world","inbox","keeper"]
token_env = "SURVEY_AGENT"
""")
    monkeypatch.setenv("SURVEY_AGENT", "short-lived-test-credential")
    app = Society(tmp_path, Model(Echo()), 0, 4, peers=config)
    try:
        async with (
            asyncio.timeout(12),
            network(tmp_path, society=app, quic_port=0, quic_encoding=encoding) as url,
        ):
            task = asyncio.create_task(app.run(url))
            try:
                async with ClientSession() as http:
                    endpoint = url.replace("ws:", "http:").removesuffix("/swp")
                    issued = await (
                        await http.post(endpoint + "/api/session", json={"channel": "game"})
                    ).json()
                async with SWPClient(
                    url,
                    identity=issued["identity"],
                    token=issued["ticket"],
                    events=[Event(spec) for spec in issued["accepts"]],
                ) as human:
                    await human.call("world", "world.join", "1", "enter", {"name": "海鸥"})
                    async with quic.Client(
                        app.peers.quic_target,
                        encoding=encoding,
                        identity="survey.ac",
                        token="short-lived-test-credential",
                        events=[api.HARBOR.accepts()],
                    ) as agent:
                        intro = await agent.join("world")
                        assert "world.observe" in intro
                        added = await agent.call(
                            "world", "world.join", "1", "enter", {"name": "潮汐"}
                        )
                        assert added["status"] == "completed"

                        async def both(peer):
                            while True:
                                event = await peer.next_event()
                                if (
                                    event.sender == "world"
                                    and len(event.content["data"]["players"]) == 2
                                ):
                                    return event.content["data"]["players"]

                        assert await both(human) == await both(agent)
                        for client in (human, agent):
                            state = await client.call("world", "world.observe", "1", "look", {})
                            assert {p["name"] for p in state["data"]["players"]} == {"海鸥", "潮汐"}
                        await agent.leave("world")
                        assert len(app.snapshot()["players"]) == 1
                    with pytest.raises(DeliveryError):
                        async with SWPClient(
                            url, identity="survey.ac", token="short-lived-test-credential"
                        ):
                            pytest.fail("QUIC credential accepted on the wrong listener")
            finally:
                task.cancel()
                with suppress(asyncio.CancelledError):
                    await task
    finally:
        app.close()
