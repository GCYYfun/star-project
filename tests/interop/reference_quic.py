"""Use the reference 0.4 Connector from a separate Python installation."""

import asyncio
import json
import sys

from quic_transport import TLS
from swp import Protocol
from swp.common.auth import Grant, TrustedPeer
from swp.common.v1.common_pb2 import TextData
from swp.interaction.v1 import interaction_pb2 as wire
from swp.sdk import AgentConnector, ConnectorConfig, Encoding, Endpoint

BINARY = sys.argv[4:] == ["pb1"]


def outcome(raw):
    if not BINARY:
        return json.loads(raw)["payload"]["content"]
    item = wire.Envelope.FromString(raw).message.outcome
    return {
        "status": {1: "accepted", 3: "completed"}[item.status],
        "sequence": item.sequence,
        "refs": list(item.refs),
        "data": {"text": TextData.FromString(item.data.protobuf).text},
    }


def endpoint(port, identity, token):
    return Endpoint(
        "127.0.0.1",
        int(port),
        identity,
        token,
        tls=TLS(ca_file=sys.argv[2], server_name="localhost"),
        encoding=Encoding.PROTOBUF if BINARY else Encoding.JSON,
    )


async def run():
    methods = frozenset(
        {
            "system.join",
            "system.leave",
            "capability.list",
            "capability.get",
            "message.outcome",
            "message.event:changed",
        }
    )
    config = ConnectorConfig(
        identity="external",
        router=endpoint(sys.argv[1], "router", "ext-token"),
        collector=endpoint(sys.argv[3], "collector", "observing") if len(sys.argv) > 3 else None,
        routed_peers={
            "world": TrustedPeer(
                "world", Protocol.INTERACTION, "external", (Grant("interaction.receive", methods),)
            )
        },
    )
    async with AgentConnector(config) as client:
        peer = client.interaction
        join = await peer.join("world")
        catalog = await peer.list_capabilities("world")
        action = wire.Envelope(id="env-one", sender="external", recipient="world")
        action.message.action.name = "inspect"
        action.message.action.action_id = "one"
        action.message.action.params.value.object_value.SetInParent()
        await peer.send(action)
        results = []
        for _ in range(2):
            event = await peer.next_message(timeout=3)
            results.append(outcome(event.raw))
        if len(sys.argv) > 3:
            from swp.observability.v1 import observability_pb2 as obs

            await client.start_observability()
            batch = obs.TelemetryUploadInput(source_instance="test-run")
            row = batch.records.add(time_unix_ms=1800000000000, kind="log")
            row.data.protobuf = TextData(text="world observed").SerializeToString()
            await client.observability.upload_confirmed(batch)
            read = await client.observability.query("test-run", 5)
            assert [x.kind for x in read.records] == ["log"]
            current = await client.observability.snapshot("ranger.1")
            assert current.target_instance == "ranger.1" and current.state == "walking"
        await peer.leave("world")
        print(json.dumps([join.introduction, [t.name for t in catalog.tools], results]), flush=True)


async def main():
    async with asyncio.timeout(10):
        await run()


asyncio.run(main())
