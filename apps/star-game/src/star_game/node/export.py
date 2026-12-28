"""Portable capability catalogs. Keep this deployment separate from Harbor's catalogs."""

import argparse
import json
from pathlib import Path

from star_gateway.directory import contracts

from .. import world


def catalogs():
    return {
        service: {"tools": [op.spec() for op in operations], "events": []}
        for service, operations in (
            ("directory", contracts.OPERATIONS),
            ("world", world.OPERATIONS),
        )
    }


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    folder = cli.parse_args().folder
    folder.mkdir(parents=True, exist_ok=True)
    for service, spec in catalogs().items():
        (folder / f"{service}.json").write_text(
            json.dumps(spec, ensure_ascii=False, indent=2) + "\n"
        )
