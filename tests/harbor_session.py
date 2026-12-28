"""Isolated, authenticated SWP test sessions for the composition example."""

import asyncio
from contextlib import asynccontextmanager

from star_harbor.network import connected, network
from star_harbor.society import Society
from star_world_protocol import Event, SWPClient


@asynccontextmanager
async def running(folder, model):
    society = Society(folder, model, 0, 8)
    try:
        async with network(folder, society=society) as url, connected(society, url):
            yield society, url
    finally:
        society.close()


async def join(url, http, channel="game"):
    host = url.replace("ws:", "http:").removesuffix("/swp")
    data = await (
        await http.post(host + "/api/session", json={"channel": channel, "scene": True})
    ).json()
    return SWPClient(
        url,
        identity=data["identity"],
        token=data["ticket"],
        events=[Event(item) for item in data["accepts"]],
    )


async def send(peer, name, params, actor="world", *, denied=False, action_id=None, revision="1"):
    result = await peer.call(actor, name, revision, "test", params, action_id=action_id)
    assert result["status"] == ("rejected" if denied else "completed"), result
    return result["data"]


async def walk_to(player, target):
    result = await send(player, "world.walk", {"target": target})
    route = result["route"]
    await asyncio.sleep((route["end"] - route["start"]) / 1000 + 0.1)
