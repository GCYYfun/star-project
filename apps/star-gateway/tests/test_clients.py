"""Exercise both authenticated HTTP surfaces through their public SDKs."""

import asyncio
from contextlib import AsyncExitStack

import pytest
from aiohttp import ClientSession
from star_gateway import GatewayClient, GatewayError, Settings, listen, model_app, serve
from star_model import Choice, ChoiceRequest, Echo, Model, ModelError, Request, star_api
from star_world_protocol import (
    AgentClient,
    DeliveryError,
    Endpoint,
    HumanClient,
    OutcomeUnknown,
    WorldClient,
    quic,
)


class LocalDecision:
    async def decide(self, query):
        return Choice(value="wait", confidence=0.9)


async def test_star_api_native_generation_and_decision():
    app = model_app(Model(Echo(), LocalDecision()), token="api")
    reports = []
    async with listen(app, 0) as port, ClientSession() as http:
        url = f"http://127.0.0.1:{port}"
        model = star_api(http, url, token="api", decisions=True, observe=reports.append)
        assert await model.generate(Request.prompt("北岸")) == "北岸"
        choice = await model.decide(
            ChoiceRequest(
                text="雾未散", instructions="决定是否出发", choices={"wait": "等待", "go": "出发"}
            )
        )
        assert choice.value == "wait"
        assert [(r.domain, r.status) for r in reports] == [
            ("language", "completed"),
            ("decision", "completed"),
        ]
        with pytest.raises(ModelError, match="upstream_http_401"):
            await star_api(http, url, token="admin").generate(Request.prompt("hello"))


@pytest.mark.parametrize(
    ("path", "name"),
    [
        ("/v1/chat/completions", "Authorization"),
        ("/v1/responses", "Authorization"),
        ("/star/v1/generate", "Authorization"),
        ("/v1/messages", "x-api-key"),
        ("/v1beta/models/local:generateContent", "x-goog-api-key"),
    ],
)
async def test_model_routes_reject_ambiguous_credentials(path, name):
    async with listen(model_app(Model(Echo()), token="api"), 0) as port, ClientSession() as http:
        headers = [("Authorization", "Bearer api"), (name, "other")]
        async with http.post(
            f"http://127.0.0.1:{port}{path}", headers=headers, json={}
        ) as response:
            assert response.status == 401


@pytest.mark.parametrize("mode", ["ws", "json1", "pb1"])
async def test_session_sdk_reissue_permissions_and_live_revocation(mode, monkeypatch, tmp_path):
    binding = "ws" if mode == "ws" else "quic"
    monkeypatch.setenv("STAR_GATEWAY_ADMIN_TOKEN", "owner-key")
    monkeypatch.setenv("ISLAND_TOKEN", "world-key")
    config = Settings(
        websocket=0 if binding == "ws" else None,
        interaction=0 if binding == "quic" else None,
        interaction_encoding="pb1" if mode == "pb1" else "json1",
        control={"port": 0},
        peer=[
            dict(
                identity="island",
                binding=binding,
                token_env="ISLAND_TOKEN",
                targets=[],
                accepts_dynamic=True,
            )
        ],
    )
    ca = tmp_path / "localhost.crt" if binding == "quic" else None
    async with asyncio.timeout(20), serve(config, tmp_path) as ports, ClientSession() as http:
        control = GatewayClient(http, ports["control"], token="owner-key")
        with pytest.raises(GatewayError, match="unauthorized"):
            await GatewayClient(http, ports["control"], token="world-key").status()
        with pytest.raises(GatewayError, match="target_not_allowed"):
            await control.issue(binding, ["unlisted"], ttl=10)
        status = await control.status()
        assert status.ready and status.bindings[binding].services == {"island": False}
        old = await control.issue(binding, ["island"], ttl=20)
        assert old.token not in repr(old)
        issued = await control.reissue(binding, old.peer_id)
        assert issued.token != old.token
        assert issued.targets == ("island",)
        assert issued.endpoint == status.bindings[binding].endpoint
        with pytest.raises(DeliveryError, match="unauthorized"):
            async with HumanClient(
                endpoint=old.endpoint, identity=old.peer_id, token=old.token, ca_file=ca
            ).connect():
                pytest.fail("superseded ticket was accepted")
        world = WorldClient(
            endpoint=issued.endpoint, identity="island", token="world-key", ca_file=ca
        )
        client = AgentClient(
            endpoint=issued.endpoint, identity=issued.peer_id, token=issued.token, ca_file=ca
        )
        membership = quic.Membership("welcome")
        options = {"membership": membership} if ca else {}
        async with world.connect(**options), client.in_world("island") as peer:
            assert (await control.get(binding, peer.identity)).state == "connected"
            assert (await control.status()).bindings[binding].services["island"]
            assert await peer.list_capabilities("island") == {"tools": [], "events": []}
            assert (peer.identity in membership.members) == bool(ca)
            with pytest.raises(GatewayError, match="already_connected"):
                await control.reissue(binding, peer.identity)
            renewed = await control.renew(binding, peer.identity, ttl=60)
            assert renewed.expires_at > issued.expires_at
            await control.revoke(binding, peer.identity)
            await peer.wait_closed()
        await control.revoke(binding, issued.peer_id)
        with pytest.raises(GatewayError, match="session_not_found"):
            await control.get(binding, issued.peer_id)


async def test_world_shutdown_does_not_mask_an_unresolved_action(tmp_path, monkeypatch):
    monkeypatch.setenv("AC_TOKEN", "ac-key")
    monkeypatch.setenv("WORLD_TOKEN", "world-key")
    config = Settings(
        interaction=0,
        peer=[
            dict(identity="ac", binding="quic", token_env="AC_TOKEN", targets=["world"]),
            dict(identity="world", binding="quic", token_env="WORLD_TOKEN", targets=["ac"]),
        ],
    )
    async with asyncio.timeout(15), serve(config, tmp_path) as ports:
        address = Endpoint(host="127.0.0.1", port=ports["quic"], protocol=quic.INTERACTION)
        ca = tmp_path / "localhost.crt"
        world = WorldClient(endpoint=address, ca_file=ca, identity="world", token="world-key")
        agent = AgentClient(endpoint=address, ca_file=ca, identity="ac", token="ac-key")
        membership = quic.Membership("hello")
        with pytest.raises(OutcomeUnknown) as error:
            async with AsyncExitStack() as stack:
                async with world.connect(membership=membership):
                    async with agent.in_world("world"):
                        assert membership.members == {"ac"}
                    assert not membership.members
                    await stack.enter_async_context(agent.in_world("world"))
                raise OutcomeUnknown("missing receipt")
        assert str(error.value) == "missing receipt"
        assert any("leave also failed" in item for item in error.value.__notes__)
