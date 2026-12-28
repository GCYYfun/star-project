"""Host the public SWP network, device authentication and local SvelteKit apps."""

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, nullcontext
from pathlib import Path

from aiohttp import web
from star_gateway import HTTP, InteractionQUIC, gateway, mount_site, router_app
from star_world_protocol import SUBPROTOCOL, quic

from .society import Society


@asynccontextmanager
async def connected(society: Society, url: str):
    """Advertise a usable deployment only after every configured provider has joined."""
    async with asyncio.TaskGroup() as tasks:
        runner = tasks.create_task(society.run(url), name="harbor")
        try:
            async with asyncio.timeout(15):
                await society.peers.ready.wait()
            yield
        finally:
            runner.cancel()


@asynccontextmanager
async def network(
    folder: Path,
    port: int = 0,
    *,
    website: Path | None = None,
    game_website: Path | None = None,
    model_label: str = "本地演示",
    decision_model: str | None = None,
    society: Society,
    quic_port: int | None = None,
    quic_encoding: str = "json1",
) -> AsyncIterator[str]:
    accounts = society.accounts
    app = router_app(society.peers.router, origins=accounts.origins)

    if not society.link_only:
        society.views.model = model_label
        society.views.decision_model = decision_model

    async def profile(request: web.Request):
        return accounts.response(society.profile(accounts.require(request)))

    app.router.add_post("/api/session", accounts.issue)
    app.router.add_post("/api/code", accounts.code)
    app.router.add_post("/api/pair", accounts.pair)
    if not society.link_only:
        app.router.add_get("/api/profile", profile)

    async def runtime(request: web.Request):
        return web.json_response(
            {
                "model": model_label,
                "decision_model": decision_model,
                "protocol": SUBPROTOCOL,
            },
            headers={"Cache-Control": "no-store"},
        )

    async def readiness(request: web.Request):
        ready = society.peers.ready.is_set()
        return web.json_response(
            {"ready": ready}, status=200 if ready else 503, headers={"Cache-Control": "no-store"}
        )

    app.router.add_get("/readyz", readiness)
    app.router.add_get("/api/runtime", runtime)

    async def snapshot(request: web.Request):
        return web.json_response(society.snapshot(), headers={"Cache-Control": "no-store"})

    if not society.link_only:
        app.router.add_get("/api/harbor", snapshot)
        mount_site(app, "/game/", game_website)
    mount_site(app, "/", website)
    listeners = {"web": HTTP(app, port)}
    if quic_port is not None:
        society.peers.quic_encoding = quic.Encoding(quic_encoding)
        cert, key = quic.local_certificate(folder / "tls")
        listeners["quic"] = InteractionQUIC(
            society.peers.quic_router,
            quic_port,
            quic.ServerTLS(cert, key),
            society.peers.quic_encoding,
        )
    elif society.peers.quic_ids:
        raise ValueError("接入表指定了 quic，请同时提供 --quic-port")
    async with (
        society.ac.serve(folder) if society.ac else nullcontext(),
        gateway(**listeners) as ports,
    ):
        if "quic" in ports:
            society.peers.quic_target = quic.Target("127.0.0.1", ports["quic"], cert)
        try:
            yield f"ws://127.0.0.1:{ports['web']}/swp"
        finally:
            society.peers.quic_target = None
