"""A third party needs only the public SDK, deployment coordinates and a credential."""

import argparse
import asyncio
import os
from pathlib import Path

from star_world_protocol import Interaction, quic, websocket


async def visit(peer: Interaction):
    catalog = await peer.list_capabilities("world")
    print("World", ", ".join(tool["name"] for tool in catalog["tools"]))
    result = await peer.call("world", "world.join", "1", "Visit the harbor", {"name": "访客"})
    if result["status"] != "completed":
        raise RuntimeError(result["data"]["text"])
    snapshot = await peer.call("world", "world.observe", "1", "Look around", {})
    print("Players", snapshot["data"]["players"])


async def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("binding", choices=("ws", "quic", "pb1"))
    parser.add_argument("--port", type=int)
    parser.add_argument("--ca", type=Path, default=Path(".star-space/tls/localhost.crt"))
    args = parser.parse_args()
    if args.binding == "ws":
        async with websocket.Client(
            f"ws://127.0.0.1:{args.port or 8710}/swp",
            identity="guest.ws",
            token=os.environ["STAR_GUEST_WS"],
        ) as client:
            await visit(client)
    else:
        target = quic.Target("127.0.0.1", args.port or 8712, ca_file=args.ca)
        async with quic.Client(
            target,
            encoding=quic.Encoding.PROTOBUF if args.binding == "pb1" else quic.Encoding.JSON,
            identity="guest.quic",
            token=os.environ["STAR_GUEST_QUIC"],
        ) as client:
            print(await client.join("world"))
            try:
                await visit(client)
            finally:
                await client.leave("world")


if __name__ == "__main__":
    asyncio.run(main())
