"""Use a device session only for admission. Every product operation is an SWP action."""

from contextlib import asynccontextmanager
from typing import Literal

from aiohttp import ClientSession
from star_world_protocol import Client, Event


@asynccontextmanager
async def device(http: ClientSession, url: str, channel: Literal["game", "link"]):
    base = url.replace("ws:", "http:").replace("wss:", "https:").removesuffix("/swp")
    async with http.post(base + "/api/session", json={"channel": channel}) as response:
        response.raise_for_status()
        grant = await response.json()
    async with Client(
        url,
        identity=grant["identity"],
        token=grant["ticket"],
        events=[Event(spec) for spec in grant["accepts"]],
    ) as client:
        yield client
