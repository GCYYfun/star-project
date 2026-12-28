"""Dispatch a local deployment without importing application code or spawning a shell."""

import argparse
import os
import sys
from pathlib import Path

DEPLOYMENTS = {
    "harbor": ("star_harbor", "serve"),
    "directory": ("star_game.node",),
    "gateway": ("star_gateway",),
}


def command(argv: list[str]) -> tuple[str, ...]:
    parser = argparse.ArgumentParser(prog="star-launcher", description="启动本地 Star Space")
    parser.add_argument("command", choices=("up", "demo", "play"))
    parser.add_argument("args", nargs=argparse.REMAINDER)
    args = parser.parse_args(argv)
    if args.command != "up":
        return ("star_harbor", args.command, *args.args)

    up = argparse.ArgumentParser(prog="star-launcher up", description="启动部署并转交应用参数")
    up.add_argument("deployment", choices=DEPLOYMENTS)
    up.add_argument("args", nargs=argparse.REMAINDER)
    target = up.parse_args(args.args)
    return (*DEPLOYMENTS[target.deployment], *target.args)


def web_assets(root: Path) -> dict[str, str]:
    """Resolve workspace builds at launch time. Installed apps can supply their own paths."""
    if not (root / "pnpm-workspace.yaml").is_file():
        return {}
    return {
        "STAR_GAME_WEB": str(root / "apps/star-game/web/build"),
        "STAR_LINK_WEB": str(root / "apps/star-link/web/build"),
    }


def main() -> None:
    target = command(sys.argv[1:])
    defaults = web_assets(Path.cwd()) if target[:2] == DEPLOYMENTS["harbor"] else {}
    os.execve(sys.executable, [sys.executable, "-u", "-m", *target], {**defaults, **os.environ})


if __name__ == "__main__":
    main()
