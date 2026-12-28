"""Export Profile 1 from the same public types used by its providers."""

import argparse
import json
from pathlib import Path

from star_game import api as game
from star_game import encounters
from star_link import direct


def catalogs() -> dict[str, dict]:
    scene = encounters.api
    return {
        "star-game/contracts/ac/1/harbor.json": {
            "tools": [
                op.spec() for op in (game.JOIN, game.SENSE, game.WALK, game.USE, *scene.OPERATIONS)
            ],
            "events": [scene.SAY.spec("accepts"), scene.HEARD.spec("emits")],
        },
        "star-link/contracts/ac/1/inbox.json": {
            "tools": [op.spec() for op in direct.api.OPERATIONS],
            "events": [],
        },
    }


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("apps", type=Path)
    folder = cli.parse_args().apps
    for name, contract in catalogs().items():
        path = folder / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(contract, indent=2, ensure_ascii=False) + "\n")
