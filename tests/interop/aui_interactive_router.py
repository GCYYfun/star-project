"""Ephemeral SWP hub for the Interactive UI SDK consumer and its provider."""

import asyncio
import sys

from star_gateway import listen, router_app
from star_world_protocol import Credential, Router


async def serve() -> None:
    router = Router(
        [
            Credential("writer", "local-writer", frozenset({"reader"})),
            Credential("reader", "local-reader", frozenset({"writer"})),
        ]
    )
    async with listen(router_app(router), 0) as port:
        print(f"ws://127.0.0.1:{port}/swp", flush=True)
        await asyncio.to_thread(sys.stdin.buffer.read, 1)


if __name__ == "__main__":
    asyncio.run(serve())
