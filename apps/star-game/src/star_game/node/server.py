"""Compose the original scene-only deployment with the shared Directory host."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from star_gateway.directory import Authority, Provider, host

from ..world import World


@asynccontextmanager
async def serve(
    path: Path,
    admin: str,
    *,
    control_port: int = 0,
    ws: int = 0,
    json1: int = 0,
    pb1: int = 0,
    ttl: int = 120,
) -> AsyncIterator[dict[str, int]]:
    def configure(authority: Authority) -> dict[str, Provider]:
        world = World(authority.db, authority.resolve)
        return {"world": Provider(world.executor, world.membership, world.collect)}

    async with host(
        path,
        admin,
        {"scene": "world"},
        configure,
        control_port=control_port,
        ws=ws,
        json1=json1,
        pb1=pb1,
        ttl=ttl,
    ) as ports:
        yield ports
