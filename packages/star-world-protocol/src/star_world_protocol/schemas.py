"""Portable Draft 2020-12 profiles. Runtime codecs also enforce stateful constraints."""

import json
from importlib.resources import files

from .interaction.codec import SUBPROTOCOL, WATCH_PROTOCOL
from .quic.framing import INTERACTION, OBSERVABILITY

_ROOT = {
    SUBPROTOCOL: "WS",
    WATCH_PROTOCOL: "WS",
    INTERACTION: "Interaction",
    OBSERVABILITY: "Observation",
}


def _document(root: str) -> dict:
    # Each consumer can safely annotate or persist its own copy.
    raw = files(__package__).joinpath("swp.schema.json").read_text(encoding="utf-8")
    source = json.loads(raw)
    del source["anyOf"]
    source["$ref"] = "#/$defs/" + root
    definitions = source.pop("$defs")
    needed = {}

    def visit(value):
        if isinstance(value, dict):
            if "$ref" in value:
                name = value["$ref"].removeprefix("#/$defs/")
                if name not in needed:
                    needed[name] = definitions[name]
                    visit(needed[name])
            for child in value.values():
                visit(child)
        elif isinstance(value, list):
            for child in value:
                visit(child)

    visit(source)
    return {**source, "$defs": needed}


def wire_schema(protocol: str = SUBPROTOCOL) -> dict:
    """Select a profile by the exact negotiated subprotocol or ALPN."""
    if protocol not in _ROOT:
        raise ValueError("unsupported SWP protocol")
    return _document(_ROOT[protocol])


def catalog_schema() -> dict:
    """Schema for the output of capability.list, without an envelope."""
    return _document("Catalog")
