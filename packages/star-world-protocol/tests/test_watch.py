"""Protocol observations have no dependency on World, membership or business topics."""

import asyncio
from copy import deepcopy
from unittest.mock import patch

import pytest
from jsonschema import Draft202012Validator
from star_world_protocol import (
    Catalog,
    Credential,
    DeliveryError,
    Event,
    Executor,
    Invalid,
    Packet,
    Router,
    Tool,
    quic,
    wire_schema,
)

TOOL = dict(name="sample.read", revision="1", description="Read", input_schema={"type": "object"})
EVENT = dict(name="sample.new", revision="1", description="New")
ACCEPT = dict(EVENT, direction="accepts")
EMIT = dict(EVENT, direction="emits")
EMPTY = {"tools": [], "events": []}


@pytest.mark.parametrize("encoding", ["json1", "pb1"])
async def test_duplex_watch(tmp_path, encoding):
    peers = {"a", "b", "c", "old"}
    hub = Router([Credential(name, name, frozenset(peers - {name})) for name in peers])
    cert, key = quic.local_certificate(tmp_path)
    enabled = {"a": True, "b": True}

    def connect(name):
        def visible(sender, item):
            return sender != "c" and (enabled[name] or item.spec.get("direction") == "accepts")

        catalog = Catalog(
            [Tool(TOOL, lambda *_: {})], [Event(ACCEPT), Event(EMIT)], visible=visible
        )
        return quic.Client(
            target,
            identity=name,
            token=name,
            encoding=encoding,
            capability_watch=name != "old",
            executor=Executor(catalog),
        )

    async with quic.listen(
        hub, "127.0.0.1", 0, tls=quic.ServerTLS(cert, key), encoding=encoding
    ) as port:
        target = quic.Target("127.0.0.1", port, cert)
        async with (
            connect("a") as a,
            connect("b") as b,
            connect("c") as c,
            connect("old") as legacy,
        ):
            notices = asyncio.Queue()

            def collect(peer, view, delta):
                notices.put_nowait((peer, view, delta))

            ab, ba = await asyncio.gather(
                a.watch_capabilities("b", collect), b.watch_capabilities("a", collect)
            )
            assert ab["watch_id"] != ba["watch_id"] and ab["version"] == ba["version"] == 0
            assert ab["tools"] == [TOOL] and ab["events"] == [ACCEPT, EMIT]
            ab["tools"].clear()
            assert a.watched_capabilities("b")["tools"] == [TOOL]
            assert (await c.watch_capabilities("a", collect))["tools"] == []
            assert (await legacy.list_capabilities("a"))["tools"] == [TOOL]
            with pytest.raises(Invalid, match="unsupported_operation"):
                await legacy.watch_capabilities("a")
            with pytest.raises(DeliveryError, match="unsupported_operation"):
                await a.watch_capabilities("old")
            assert not await a.publish_capabilities()

            enabled["a"] = False
            sent = await a.publish_capabilities()
            assert set(sent) == {"b"}
            source, view, delta = await asyncio.wait_for(notices.get(), 2)
            assert (source, view["version"], view["events"], view["tools"]) == (
                "a",
                1,
                [ACCEPT],
                [],
            )
            assert delta["removed"] == {
                "tools": [{"name": "sample.read", "revision": "1"}],
                "events": [{"name": "sample.new", "revision": "1", "direction": "emits"}],
            }
            assert delta["added"] == EMPTY
            assert a.watched_capabilities("b")["version"] == 0
            assert not await a.publish_capabilities()
            enabled["a"] = True
            await a.publish_capabilities()
            _, view, delta = await asyncio.wait_for(notices.get(), 2)
            assert delta["added"] == {"tools": [TOOL], "events": [EMIT]}
            assert view["version"] == 2 and view["events"] == [ACCEPT, EMIT]
            await b.unwatch_capabilities("a")
            assert b.watched_capabilities("a") is None
            enabled["a"] = enabled["b"] = False
            assert not await a.publish_capabilities()
            assert set(await b.publish_capabilities()) == {"a"}
            assert (await asyncio.wait_for(notices.get(), 2))[0] == "b"
            assert notices.empty()

            # Delay EXCHANGE completion so a valid DELIVERY precedes the initial snapshot.
            original = b._channel.exchange
            received = asyncio.Event()
            receive = b._watches.receive

            def notify(*args):
                receive(*args)
                received.set()

            async def early(request):
                answer = await original(request)
                enabled["a"] = True
                await a.publish_capabilities()
                await asyncio.wait_for(received.wait(), 2)
                return answer

            with (
                patch.object(b._channel, "exchange", early),
                patch.object(b._watches, "receive", notify),
            ):
                recovered = await b.watch_capabilities("a")
            assert recovered["version"] == 1 and recovered["tools"] == [TOOL]
            assert recovered == b.watched_capabilities("a")
        assert a.watched_capabilities("b") is None


def test_changed_validation():
    good = dict(
        watch_id="one",
        base_version=0,
        version=1,
        added={"tools": [TOOL], "events": [EMIT]},
        removed=EMPTY,
    )

    def packet(c):
        return Packet.create("a", "b", "capability", "changed", c)

    obj = packet(good).fields()
    for schema in [wire_schema(), wire_schema(quic.INTERACTION)]:
        Draft202012Validator(schema).validate(obj)
    assert Packet.read(obj).content == good
    for diff in [
        {"version": True},
        {"version": 2},
        {"watch_id": ""},
        {"base_version": -1},
        {"added": EMPTY},
        {"x": 4},
        {"added": {"tools": [TOOL, TOOL], "events": []}},
        {"removed": {"tools": [], "events": [{"name": "e", "revision": "1"}]}},
        {
            "removed": {
                "tools": [],
                "events": [{"name": "sample.new", "direction": "emits", "revision": "1"}],
            }
        },
    ]:
        with pytest.raises(Invalid):
            packet({**deepcopy(good), **diff}).encode()
