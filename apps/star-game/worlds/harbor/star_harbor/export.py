"""Discover Harbor's public capabilities without exposing service-only operations."""

from pathlib import Path
from tempfile import TemporaryDirectory

from star_model import Echo, Model
from star_world_protocol import version

from .contracts import INTERNAL
from .duties import RESERVED
from .society import Society
from .survey import SURVEY


def catalogs() -> dict[str, dict]:
    """No credentials or user state. Omit commands reserved for internal principals."""
    with TemporaryDirectory() as scratch:
        app = Society(Path(scratch), Model(Echo()), 0, 20)
        try:
            public = {}
            for actor, executor in app.peers.executors.items():
                private = {version(t.kind) for t in INTERNAL.get(actor, {})}
                private.update((op.name, op.revision) for op in (*RESERVED, SURVEY))
                registered = executor.catalog.specs
                public[actor] = {
                    "tools": [
                        spec
                        for spec in registered["tools"]
                        if (spec["name"], spec["revision"]) not in private
                    ],
                    "events": registered["events"],
                }
            return public
        finally:
            app.close()
