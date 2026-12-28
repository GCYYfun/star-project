"""Run an isolated AC directory, embedded SWP hubs and an island on loopback."""

import argparse
import asyncio
import os
import signal
from pathlib import Path

from .server import serve


async def run(args):
    done = asyncio.Event()
    loop = asyncio.get_running_loop()
    loop.add_signal_handler(signal.SIGTERM, done.set)
    async with serve(
        args.database,
        os.getenv("STAR_DIRECTORY_ADMIN_TOKEN", ""),
        control_port=args.control,
        ws=args.ws,
        json1=args.json1,
        pb1=args.pb1,
        ttl=args.ttl,
    ) as ports:
        print("127.0.0.1", " ".join(f"{name}={port}" for name, port in ports.items()), flush=True)
        await done.wait()


if __name__ == "__main__":
    cli = argparse.ArgumentParser(prog="python -m star_game.node", description=__doc__)
    cli.add_argument("--database", type=Path, default=Path(".star-space/directory/characters.db"))
    cli.add_argument("--control", type=int, default=8730)
    cli.add_argument("--ws", type=int, default=8731)
    cli.add_argument("--json1", type=int, default=8732)
    cli.add_argument("--pb1", type=int, default=8733)
    cli.add_argument("--ttl", type=int, default=120)
    try:
        asyncio.run(run(cli.parse_args()))
    except KeyboardInterrupt:
        pass
    except (ValueError, OSError) as error:
        cli.error(str(error))
