"""External SWP SDK only. The launcher passes one delegated ticket on stdin."""

import asyncio
import json
import sys


async def websocket(spec):
    from swp_websocket import Client

    url = f"ws://127.0.0.1:{spec['endpoint']['port']}/swp"
    async with Client(url, identity=spec["peer_id"], token=spec["token"]) as client:
        catalog = await client.list_capabilities("station")
        assert [tool["name"] for tool in catalog["tools"]] == ["inspect"]
        outcome = await client.call("station", "inspect", "1", "check", {})
        assert outcome["status"] == "completed" and outcome["data"] == {"text": "visible"}


async def quic(spec):
    from quic_transport import TLS
    from swp import Protocol
    from swp.common.auth import Grant, TrustedPeer
    from swp.interaction.v1 import interaction_pb2 as wire
    from swp.protobuf.values import from_value
    from swp.sdk import AgentConnector, ConnectorConfig, Encoding, Endpoint

    name = spec["peer_id"]
    address = spec["endpoint"]
    binary = address["protocol"].endswith("-pb1")
    endpoint = Endpoint(
        address["host"],
        address["port"],
        "router",
        spec["token"],
        tls=TLS(ca_file=sys.argv[1], server_name="localhost"),
        encoding=Encoding.PROTOBUF if binary else Encoding.JSON,
    )
    receive = frozenset({"system.join", "system.leave", "capability.list", "message.outcome"})
    station = TrustedPeer(
        "station", Protocol.INTERACTION, name, (Grant("interaction.receive", receive),)
    )
    config = ConnectorConfig(identity=name, router=endpoint, routed_peers={"station": station})
    async with AgentConnector(config) as client:
        peer = client.interaction
        assert (await peer.join("station")).introduction == "Welcome"
        assert [t.name for t in (await peer.list_capabilities("station")).tools] == ["inspect"]
        packet = wire.Envelope(id="request", sender=name, recipient="station")
        action = packet.message.action
        action.name = "inspect"
        action.action_id = "read"
        action.params.value.object_value.SetInParent()
        await peer.send(packet)
        response = (await peer.next_message(timeout=5)).envelope
        assert response.sender == "station" and response.recipient == name
        result = response.message.outcome
        assert list(result.refs) == ["read"] and result.status == 3
        assert from_value(result.data.value) == {"text": "visible"}
        await peer.leave("station")


async def main():
    ticket = json.load(sys.stdin)
    async with asyncio.timeout(10):
        if ticket["binding"] == "ws":
            await websocket(ticket)
        else:
            await quic(ticket)


asyncio.run(main())
