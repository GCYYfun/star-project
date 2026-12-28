"""Black-box client of the reference Connector SDK, without Star Space on its import path."""

import asyncio
import json
import sys
from uuid import uuid4

from quic_transport import TLS
from swp import Protocol
from swp.common.auth import Grant, TrustedPeer
from swp.interaction.v1 import interaction_pb2 as wire
from swp.protobuf.values import from_value, to_value
from swp.sdk import AgentConnector, ConnectorConfig, Encoding, Endpoint

IDENTITY = "island.visitor"


def settings():
    methods = frozenset(
        [
            "system.join",
            "system.leave",
            "capability.list",
            "capability.get",
            "message.outcome",
            "message.event:harbor.snapshot",
            "message.event:world.scene",
        ]
    )
    world = TrustedPeer(
        "world", Protocol.INTERACTION, IDENTITY, (Grant("interaction.receive", methods),)
    )
    return ConnectorConfig(
        identity=IDENTITY,
        router=Endpoint(
            "127.0.0.1",
            int(sys.argv[1]),
            "router",
            "short-lived-visitor",
            tls=TLS(ca_file=sys.argv[2], server_name="localhost"),
            encoding=Encoding.PROTOBUF if sys.argv[3] == "pb1" else Encoding.JSON,
        ),
        routed_peers={"world": world},
    )


async def call(peer, tool, **params):
    packet = wire.Envelope(id=uuid4().hex, sender=IDENTITY, recipient="world")
    action = packet.message.action
    action.action_id = uuid4().hex
    action.name = tool
    action.intent = "Explore the island"
    action.params.value.CopyFrom(to_value(params))
    await peer.send(packet)
    while True:
        result = (await peer.next_message(timeout=6)).envelope
        assert result.sender == "world" and result.recipient == IDENTITY
        if result.message.HasField("event"):
            continue
        update = result.message.outcome
        assert list(update.refs) == [action.action_id]
        if update.status in (1, 2):
            continue
        assert update.status == 3, (tool, update.status)
        return from_value(update.data.value)


async def visit():
    async with AgentConnector(settings()) as connector:
        peer = connector.interaction
        await peer.join("world")
        catalog = await peer.list_capabilities("world")
        tools = {tool.name: tool for tool in catalog.tools}
        assert {"world.join", "world.walk", "world.sense", "world.look"} <= tools.keys()
        ref = wire.CapabilityGetInput(
            kind=wire.CAPABILITY_KIND_TOOL, name="world.walk", revision=tools["world.walk"].revision
        )
        details = await peer.get_capability("world", ref)
        assert details.tool == tools["world.walk"]
        await call(peer, "world.join", name="水手")
        status = await call(peer, "world.sense")
        assert "bridge" in status["scene"]["projects"] and "pack" in status
        walk = await call(peer, "world.walk", target="mill")
        print(json.dumps([status["self_id"], walk["route"]]), flush=True)
        await asyncio.to_thread(sys.stdin.readline)
        await peer.leave("world")


asyncio.run(visit())
