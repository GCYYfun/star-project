"""The two public transport SDKs must be usable by application authors without a gateway app."""

import asyncio
from unittest.mock import Mock

import pytest
from aioquic.quic.events import StreamDataReceived
from star_world_protocol import (
    Credential,
    DeliveryError,
    Event,
    OutcomeUnknown,
    RemoteError,
    Router,
    Tool,
)
from star_world_protocol.quic import (
    Client,
    Membership,
    ServerTLS,
    Target,
    listen,
    local_certificate,
)
from star_world_protocol.quic.framing import Invalid, Kind, read_varint, varint
from star_world_protocol.quic.transport import Connection


@pytest.mark.parametrize("value", [0, 1, 63, 64, 16383, 16384, 2**30 - 1, 2**30, 2**62 - 1])
async def test_minimal_varint(value):
    reader = asyncio.StreamReader()
    raw = varint(value)
    reader.feed_data(raw)
    assert await read_varint(reader) == value
    assert len(raw) == (1 if value < 64 else 2 if value < 16384 else 4 if value < 2**30 else 8)


async def test_reject_padded():
    reader = asyncio.StreamReader()
    reader.feed_data(bytes([0x40, 0]))
    with pytest.raises(Invalid):
        await read_varint(reader)


async def test_json_observer_gets_detached_wire_envelopes(tmp_path):
    hub = Router(
        [
            Credential("world", "w", frozenset({"visitor"})),
            Credential("visitor", "v", frozenset({"world"})),
        ]
    )
    cert, key = local_certificate(tmp_path)
    traced = []
    hops = []

    def hop(source, target, packet):
        hops.append((source, target, packet))

    def observe(packet):
        traced.append(packet)
        if packet["payload"]["content"].get("method") == "join":
            packet["sender"] = "unrelated"
            packet["payload"]["content"].clear()
            raise RuntimeError("Stop collecting")

    with pytest.raises(ValueError, match="json1"):
        listen(hub, "127.0.0.1", 0, tls=ServerTLS(cert, key), encoding="pb1", on_json=observe)
    with pytest.raises(ValueError, match="json1"):
        listen(hub, "127.0.0.1", 0, tls=ServerTLS(cert, key), encoding="pb1", on_json_hop=hop)
    async with listen(
        hub, "127.0.0.1", 0, tls=ServerTLS(cert, key), on_json=observe, on_json_hop=hop
    ) as port:
        endpoint = Target("127.0.0.1", port, cert)
        members = Membership("Welcome")
        async with (
            Client(endpoint, identity="world", token="w", role="world", membership=members),
            Client(endpoint, identity="visitor", token="v") as visitor,
        ):
            assert await visitor.join("world") == "Welcome"
            assert members.members == {"visitor"}
            assert [(start, end) for start, end, _ in hops] == [
                ("world", "router"),
                ("router", "world"),
                ("visitor", "router"),
                ("router", "visitor"),
                ("visitor", "router"),
                ("router", "world"),
                ("world", "router"),
                ("router", "visitor"),
            ]
            assert [p for _, _, p in hops[:4]] == traced[:4]
            for index in (4, 6):
                assert hops[index][2] == hops[index + 1][2]
                assert hops[index][2] is not hops[index + 1][2]
            assert hops[4][2]["sender"] == "visitor"
            assert hops[4][2]["recipient"] == "world"
            await visitor.leave("world")
            assert not members.members
            assert len(hops) == 12
    assert len(traced) == 5
    assert all("token" not in p["payload"]["content"]["input"] for p in traced[:4:2])


async def test_hop_observer_does_not_report_an_unsent_request(tmp_path, monkeypatch):
    cert, key = local_certificate(tmp_path)
    hub = Router(
        [
            Credential("world", "w", frozenset({"visitor"})),
            Credential("visitor", "v", frozenset({"world"})),
        ]
    )
    hops = []

    def observe(source, target, packet):
        hops.append((source, target))

    original = Connection.open

    def fail_relay(conn, kind, data):
        if kind == Kind.EXCHANGE and not conn.wire.configuration.is_client:
            raise ConnectionError("downstream closed")
        return original(conn, kind, data)

    async with listen(hub, "127.0.0.1", 0, tls=ServerTLS(cert, key), on_json_hop=observe) as port:
        endpoint = Target("127.0.0.1", port, cert)
        async with (
            Client(endpoint, identity="world", token="w", role="world"),
            Client(endpoint, identity="visitor", token="v") as visitor,
        ):
            hops.clear()
            monkeypatch.setattr(Connection, "open", fail_relay)
            # A downstream connection error is reported as uncertain to the sender.
            with pytest.raises(OutcomeUnknown, match="downstream_unconfirmed"):
                await visitor.list_capabilities("world")
            assert hops == [("visitor", "router")]


@pytest.mark.parametrize("client", [True, False])
async def test_rejected_exchange_preserves_final_size(client):
    wire = Mock()
    wire.configuration.is_client = client
    stream = 4 if client else 5
    wire.get_next_available_stream_id.return_value = stream
    conn = Connection(wire, handler=Mock(), alpn="test", on_close=Mock())
    conn.transmit = Mock()
    fin = StreamDataReceived(data=b"", end_stream=True, stream_id=stream)

    # The empty reply may reach EXCHANGE before the diagnostic on CONTROL.
    asyncio.get_running_loop().call_soon(conn.quic_event_received, fin)
    with pytest.raises(asyncio.IncompleteReadError):
        await conn.exchange(b"request", 1)
    wire.reset_stream.assert_not_called()
    wire.stop_stream.assert_not_called()
    assert not conn.incoming

    # Or CONTROL may cancel the wait before the reply arrives.
    wire.get_next_available_stream_id.return_value = stream + 4
    with pytest.raises(TimeoutError):
        await conn.exchange(b"request", 0)
    wire.stop_stream.assert_called_once_with(stream + 4, 1)
    wire.reset_stream.assert_not_called()
    conn.quic_event_received(StreamDataReceived(data=b"", end_stream=True, stream_id=stream + 4))
    assert not conn.incoming and not conn.tasks


TOOL = {
    "name": "inspect",
    "revision": "1",
    "input_schema": {"type": "object", "additionalProperties": False},
    "description": "Inspect the observatory",
}
EVENT = {"name": "changed", "revision": "1", "description": "Observation posted"}


@pytest.mark.parametrize("encoding", ["json1", "pb1"])
async def test_quic_peer_lifecycle(tmp_path, encoding):
    cert, key = local_certificate(tmp_path)
    hub = Router(
        [
            Credential("world", "w", frozenset(["explorer"])),
            Credential("explorer", "e", frozenset(["world"])),
        ]
    )
    membership = Membership("Welcome")
    calls = []

    async def inspect(ctx, _):
        calls.append(ctx.id)
        await ctx.accepted("accepted")
        await ctx.running({"text": "reading"})
        return {"text": "stars"}

    async with (
        asyncio.timeout(10),
        listen(hub, "127.0.0.1", 0, tls=ServerTLS(cert, key), encoding=encoding) as port,
    ):
        endpoint = Target("127.0.0.1", port, ca_file=cert, server_name="localhost")
        async with (
            Client(
                endpoint,
                encoding=encoding,
                identity="world",
                token="w",
                role="world",
                membership=membership,
                tools=[Tool(TOOL, inspect)],
                events=[Event({**EVENT, "direction": "emits"})],
            ) as world,
            Client(
                endpoint,
                encoding=encoding,
                identity="explorer",
                token="e",
                role="agent",
                events=[Event({**EVENT, "direction": "accepts"})],
            ) as agent,
        ):
            assert hub.connected == {"world", "explorer"}
            unknown = b"\xff\xff" if encoding == "pb1" else {"version": "future"}
            for family in ("system", "capability"):
                with pytest.raises(RemoteError, match="unsupported_operation"):
                    await agent._channel.request("world", family, "future", unknown)
                assert not membership.members
            assert await agent.join("world") == "Welcome"
            assert await agent.join("world") == "Welcome"
            assert membership.members == {"explorer"}
            assert (await agent.list_capabilities("world"))["tools"] == [TOOL]
            assert await agent.get_capability("world", "tool", "inspect", "1") == TOOL
            runs = []
            for _ in range(2):
                call = await agent.start_action(
                    "world", "inspect", "1", "look", {}, action_id="one"
                )
                runs.append([item async for item in call])
            assert runs[0] == runs[1] and calls == ["one"]
            assert [o["status"] for o in runs[0]] == ["accepted", "running", "completed"]
            await world.emit_event("explorer", "changed", "1", {"text": "clear"}, refs=["one"])
            assert (await agent.next_event()).content["data"] == {"text": "clear"}
            await agent.leave("world")
            assert not membership.members
            assert (await agent.call("world", "inspect", "1", "read", {}))["status"] == "rejected"
            for _ in range(8):
                with pytest.raises(DeliveryError):
                    await agent.list_capabilities("unavailable")
                assert (await agent.list_capabilities("world"))["tools"] == [TOOL]
        with pytest.raises(DeliveryError):
            async with Client(endpoint, identity="explorer", token="wrong", encoding=encoding):
                pytest.fail("unexpected admission")
