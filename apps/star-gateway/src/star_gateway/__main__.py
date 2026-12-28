"""Run a standalone loopback model API, SWP routers or observation collector."""

import argparse
import asyncio
import json
import signal
import tomllib
from pathlib import Path

from .configuration import Settings
from .server import serve


async def run(path: Path, *, ready_json: bool = False, check: bool = False):
    settings = Settings.model_validate(tomllib.loads(await asyncio.to_thread(path.read_text)))
    if check:
        settings.check()
        print("Gateway configuration OK")
        return
    stopped = asyncio.Event()
    loop = asyncio.get_running_loop()
    if hasattr(signal, "SIGTERM"):
        try:
            loop.add_signal_handler(signal.SIGTERM, stopped.set)
        except NotImplementedError:
            pass
    async with serve(settings, path.parent / ".star-space/tls") as ports:
        if ready_json:
            print(json.dumps({"host": "127.0.0.1", "ports": ports}), flush=True)
        else:
            print(
                "127.0.0.1", " ".join(f"{name}={port}" for name, port in ports.items()), flush=True
            )
        await stopped.wait()


def main():
    parser = argparse.ArgumentParser(prog="star-gateway", description=__doc__)
    parser.add_argument("config", type=Path)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument(
        "--check",
        action="store_true",
        help="Validate topology without reading secrets or listening",
    )
    mode.add_argument(
        "--ready-json", action="store_true", help="Print bound ports as one JSON line"
    )
    args = parser.parse_args()
    try:
        asyncio.run(run(args.config, ready_json=args.ready_json, check=args.check))
    except KeyboardInterrupt:
        pass
    except (OSError, ValueError) as e:
        parser.error(str(e))


if __name__ == "__main__":
    main()
