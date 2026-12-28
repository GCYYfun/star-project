"""Private process bootstrap. Each peer receives only its own configuration via stdin."""

import asyncio
import json
import sys
from contextlib import AsyncExitStack
from pathlib import Path

from star_world_protocol import AgentClient, Endpoint, HumanClient, WorldClient


def client(role, data):
    return role(
        endpoint=Endpoint.model_validate(data["endpoint"]),
        identity=data["identity"],
        token=data["token"],
        ca_file=Path(data["ca"]) if data.get("ca") else None,
    )


async def run(role: str, config: dict):
    connections = config["connections"]
    if role == "human":
        from .human import exercise

        result = await exercise(client(HumanClient, connections[0]), **config["task"])
        print(json.dumps(result), flush=True)
        return

    async with AsyncExitStack() as stack:
        if role == "world":
            from .world import Beacon

            beacon = Beacon(config["agent"])
            # In mixed mode the WS projection is read-only, only the QUIC leg can write.
            for location in connections:
                world = client(WorldClient, location)
                await stack.enter_async_context(
                    beacon.serve(world, writable=world.endpoint.binding == config["writable"])
                )
        elif role == "agent":
            from aiohttp import ClientSession
            from star_model import star_api

            from .agent import Guide

            http = await stack.enter_async_context(ClientSession())
            model = star_api(http, **config["model"])
            guide = Guide(model, config["world"])
            peers = [client(AgentClient, entry) for entry in connections]
            await stack.enter_async_context(guide.serve(*peers))
        else:
            raise ValueError("Unknown role")
        print(json.dumps({"ready": role}), flush=True)
        # EOF means the owner has finished, including when it exits unexpectedly.
        await asyncio.to_thread(sys.stdin.buffer.readline)


if __name__ == "__main__":
    asyncio.run(run(sys.argv[1], json.loads(sys.stdin.buffer.readline())))
