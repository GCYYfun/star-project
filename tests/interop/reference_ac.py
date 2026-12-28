"""Alternative implementation, using only the separately installed original QUIC SDK."""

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


async def reply_to_last(send, directory, inbox):
    """Only a fresh lease and the public inbox API provide the previous context."""
    ac = await send(directory, "ac.attach", profile="1", modules=["direct"], required=["direct"])
    assert ac["enabled"] == ["direct"]
    pending = await send(inbox, "inbox.sync")
    assert [c["position"] for c in pending["changes"]] == [2]
    (contact,) = (await send(inbox, "contact.list"))["items"]
    ref = {field: contact[field] for field in ("thread_id", "revision")}
    first, last = (await send(inbox, "dm.history", **ref))["items"]
    reply = await send(
        inbox,
        "dm.append",
        **ref,
        send_id=uuid4().hex,
        reply_to=last["message_id"],
        text="我还记得" + first["text"],
    )
    await send(inbox, "inbox.ack", cursor=pending["next_cursor"])
    await send(directory, "ac.detach", epoch=ac["epoch"])
    # Expose correlation IDs to the test runner, never the private texts.
    print(
        json.dumps(
            {
                "subject_id": ac["subject_id"],
                "epoch": ac["epoch"],
                "thread_id": ref["thread_id"],
                "message_id": reply["message_id"],
            }
        ),
        flush=True,
    )


async def run(ticket):
    source = ticket["peer_id"]
    services = ticket["services"]
    directory = services["directory"]
    endpoint = ticket["endpoint"]
    receive = frozenset({"system.join", "system.leave", "capability.list", "message.outcome"})
    config = ConnectorConfig(
        identity=source,
        router=Endpoint(
            endpoint["host"],
            endpoint["port"],
            "router",
            ticket["token"],
            tls=TLS(ca_file=sys.argv[1], server_name="localhost"),
            encoding=Encoding.PROTOBUF if endpoint["protocol"].endswith("pb1") else Encoding.JSON,
        ),
        routed_peers={
            name: TrustedPeer(
                name, Protocol.INTERACTION, source, (Grant("interaction.receive", receive),)
            )
            for name in services.values()
        },
    )
    async with AgentConnector(config) as client:
        channel = client.interaction

        async def send(destination, tool, **params):
            envelope = wire.Envelope(id=uuid4().hex, sender=source, recipient=destination)
            command = envelope.message.action
            command.name = tool
            command.action_id = uuid4().hex
            command.params.value.CopyFrom(to_value(params))
            await channel.send(envelope)
            reply = (await channel.next_message(timeout=5)).envelope
            assert reply.sender == destination and reply.recipient == source
            result = reply.message.outcome
            assert list(result.refs) == [command.action_id] and result.status == 3
            return from_value(result.data.value)

        catalog = await channel.list_capabilities(directory)
        assert {"ac.attach", "ac.renew", "ac.detach"} <= {t.name for t in catalog.tools}
        if "world" not in services:
            await reply_to_last(send, directory, services["inbox"])
            return
        world = services["world"]
        ac = await send(directory, "ac.attach", profile="1", modules=["scene"], required=["scene"])
        await channel.join(world)
        await send(world, "world.join", name=ac["name"])
        state = await send(world, "world.sense")
        body = next(a for a in state["scene"]["actors"] if a["id"] == state["self_id"])
        print(
            json.dumps(
                {
                    "subject_id": ac["subject_id"],
                    "epoch": ac["epoch"],
                    "actor_id": state["self_id"],
                    "name": body["name"],
                    "role": body["role"],
                    "destination": body["route"]["points"][-1],
                    "pack": state["pack"],
                }
            ),
            flush=True,
        )
        await channel.leave(world)
        await send(directory, "ac.detach", epoch=ac["epoch"])


asyncio.run(run(json.load(sys.stdin)))
