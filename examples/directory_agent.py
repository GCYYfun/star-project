"""A replaceable AC. Only the SWP package, an optional public CA and a one-use ticket."""

import argparse
import asyncio
import json
import sys
import time
from hashlib import sha256
from pathlib import Path
from ssl import PEM_cert_to_DER_cert

from star_world_protocol import SWPClient, quic


def connection(grant, ca):
    endpoint = grant["endpoint"]
    host, port = endpoint["host"], endpoint["port"]
    auth = {"identity": grant["peer_id"], "token": grant["token"]}
    if grant["binding"] == "ws":
        return SWPClient(f"ws://{host}:{port}{endpoint['path']}", **auth)
    if (
        not ca
        or sha256(PEM_cert_to_DER_cert(ca.read_text())).hexdigest()
        != endpoint["certificate_sha256"]
    ):
        raise ValueError("Provide the matching public certificate with --ca")
    encoding = {quic.INTERACTION: "json1", quic.INTERACTION_PB1: "pb1"}[endpoint["protocol"]]
    return quic.Client(quic.Target(host, port, ca), encoding=encoding, **auth)


async def visit(grant, args):
    directory = grant["services"]["directory"]
    world = grant["services"]["world"]
    async with connection(grant, args.ca) as peer:

        async def invoke(service, tool, **params):
            result = await peer.call(service, tool, "1", tool, params)
            if result["status"] != "completed":
                raise RuntimeError(f"{tool} was refused")
            return result["data"]

        character = await invoke(
            directory, "ac.attach", profile="1", modules=["scene"], required=["scene"]
        )
        if grant["binding"] == "quic":
            await peer.join(world)
        await invoke(world, "world.join", name=character["name"])
        if args.gather:
            route = (await invoke(world, "world.walk", target="pine"))["route"]
            await asyncio.sleep(max(0, route["end"] / 1000 - time.time()))
            await invoke(world, "world.use", verb="gather", site="pine")
        view = await invoke(world, "world.sense")
        me = next(actor for actor in view["scene"]["actors"] if actor["id"] == view["self_id"])
        print(
            json.dumps(
                {
                    "subject_id": character["subject_id"],
                    "epoch": character["epoch"],
                    "name": me["name"],
                    "role": me["role"],
                    "actor_id": me["id"],
                    "destination": me["route"]["points"][-1],
                    "pack": view["pack"],
                },
                ensure_ascii=False,
            ),
            flush=True,
        )
        if args.stay:
            lease = character
            while not peer.closed:
                delay = max(0, lease["renew_at"] / 1000 - time.time())
                try:
                    await asyncio.wait_for(peer.wait_closed(), delay)
                except TimeoutError:
                    lease = await invoke(directory, "ac.renew", epoch=character["epoch"])
        else:
            if grant["binding"] == "quic":
                await peer.leave(world)
            await invoke(directory, "ac.detach", epoch=character["epoch"])


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--ca", type=Path)
    cli.add_argument("--gather", action="store_true")
    cli.add_argument("--stay", action="store_true")
    asyncio.run(visit(json.loads(sys.stdin.readline()), cli.parse_args()))
