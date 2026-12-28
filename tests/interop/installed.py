"""Wheel smoke test. Run with python -I outside the workspace's editable environment."""

import asyncio
import importlib
import sys
from importlib.metadata import version
from pathlib import Path

from star_agent import Agent
from star_game import Player, api
from star_gateway import HTTP, gateway
from star_link import Contacts
from star_model import Echo, Model, Request
from star_world_protocol import Backoff, Connector, Hub, catalog_schema, quic, wire_schema


def check():
    prefix = Path(sys.prefix).resolve()
    packages = (
        "star_agent",
        "star_model",
        "star_game",
        "star_gateway",
        "star_link",
        "star_world_protocol",
    )
    for name in packages:
        package = importlib.import_module(name)
        origin = Path(package.__file__).resolve()
        if not origin.is_relative_to(prefix) or "site-packages" not in origin.parts:
            raise RuntimeError(f"{name} did not load from the isolated installation")
        print(name, version(name))
    assert set(wire_schema()["$defs"]) and catalog_schema()["$defs"]
    assert quic.protobuf_contract().descriptor_set
    assert api.APPROACH.name == "world.approach"
    assert all(
        callable(item) for item in (Agent, Player, HTTP, gateway, Contacts, Hub, Connector, Backoff)
    )
    assert asyncio.run(Model(Echo()).generate(Request.prompt("ping")))


if __name__ == "__main__":
    check()
