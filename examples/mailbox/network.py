"""Disposable development mailbox. Kept separate from the SWP deployment."""

from contextlib import asynccontextmanager
from pathlib import Path

from aiohttp import web
from star_gateway import listen, mailbox, mount_site
from star_world_protocol.mailbox import Hub

from .characters import ASSISTANT, KEEPER, LINK, PLAYER, WORLD
from .world import LiveHarbor

ROUTES = {
    WORLD: {KEEPER},
    PLAYER: {KEEPER},
    LINK: {KEEPER, ASSISTANT},
    KEEPER: {PLAYER, LINK, WORLD, ASSISTANT},
    ASSISTANT: {LINK, KEEPER},
}


def token(identity: str) -> str:
    return f"demo-{identity}"


@asynccontextmanager
async def network(
    folder: Path,
    *,
    website: Path | None = None,
    game_website: Path | None = None,
    harbor: LiveHarbor | None = None,
):
    grants = {
        token(key): mailbox.Grant(key, frozenset(destinations))
        for key, destinations in ROUTES.items()
    }
    with Hub(folder / "hub.sqlite") as hub:
        app = mailbox.hub_app(hub, grants)
        if harbor is not None:

            async def snapshot(request: web.Request):
                return web.json_response(harbor.snapshot(), headers={"Cache-Control": "no-store"})

            app.router.add_get("/api/harbor", snapshot)
        mount_site(app, "/game/", game_website)
        mount_site(app, "/", website)
        async with listen(app, 0) as port:
            yield f"ws://127.0.0.1:{port}/swp"
