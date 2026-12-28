"""The gateway can boot in its own environment without the example composition."""

import pytest
from aiohttp import ClientSession, web
from star_gateway import HTTP, gateway, listen
from star_gateway.__main__ import Settings, serve
from star_world_protocol import SWPClient, Tool, quic


async def test_standalone_gateway_all_bindings(tmp_path, monkeypatch):
    monkeypatch.setenv("STAR_GATEWAY_TOKEN", "local")
    data = dict(
        http=0,
        websocket=0,
        interaction=0,
        observation=0,
        peer=[],
        observer=[dict(identity="observer", write=["run1"], read=["run1"], token_env="OBS")],
    )
    monkeypatch.setenv("OBS", "observe")
    for mode in ["ws", "quic"]:
        for identity, other in (("visitor", "service"), ("service", "visitor")):
            env = f"{mode}_{identity}".upper()
            monkeypatch.setenv(env, env)
            data["peer"].append(
                dict(identity=identity, binding=mode, token_env=env, targets=[other])
            )
    async with serve(Settings(**data), tmp_path) as bound, ClientSession() as http:
        host = "127.0.0.1"
        cert = tmp_path / "localhost.crt"
        async with http.get(f"http://{host}:{bound['http']}/healthz") as health:
            assert (await health.json())["ready"]
        spec = dict(name="ping", revision="1", description="Ping", input_schema={"type": "object"})
        tools = [Tool(spec, lambda ctx, p: {"text": "pong"})]
        for mode in ["ws", "quic"]:
            target = (
                f"ws://{host}:{bound['ws']}/swp"
                if mode == "ws"
                else quic.Target(host, bound["quic"], cert)
            )
            cls = SWPClient if mode == "ws" else quic.Client
            async with (
                cls(target, identity="service", token=mode.upper() + "_SERVICE", tools=tools),
                cls(target, identity="visitor", token=mode.upper() + "_VISITOR") as client,
            ):
                assert (await client.call("service", "ping", "1", "health", {}))["data"] == {
                    "text": "pong"
                }
        async with quic.Observer(
            quic.Target(host, bound["observation"], cert), identity="observer", token="observe"
        ) as obs:
            assert await obs.query("run1") == []


async def test_failed_bind_releases_earlier_listeners():
    cleaned = []

    async def mark(_):
        cleaned.append(1)

    app = web.Application()
    app.on_cleanup.append(mark)
    async with listen(web.Application(), 0) as occupied:
        with pytest.raises(OSError):
            async with gateway(first=HTTP(app, 0), second=HTTP(web.Application(), occupied)):
                pytest.fail("gateway claimed readiness")
    assert cleaned == [1]
