"""Contract and failure semantics independent of the host and example world."""

import asyncio
import sqlite3

import pytest
from star_world_protocol import (
    CancelAction,
    Catalog,
    Event,
    Executor,
    Invalid,
    Packet,
    RejectAction,
    Tool,
)
from star_world_protocol.interaction.capabilities import RemoteCatalog, check
from star_world_protocol.interaction.codec import loads

INPUT = {"type": "object", "additionalProperties": False}
SPEC = {
    "name": "inspect",
    "revision": "2",
    "description": "Inspect one room",
    "input_schema": INPUT,
}


def command(identity="reader", intent="read", params=None, action_id="key"):
    return Packet.create(
        identity,
        "room",
        "message",
        "action",
        dict(action_id=action_id, name="inspect", revision="2", intent=intent, params=params or {}),
    )


@pytest.mark.parametrize(
    "raw",
    [
        b"\xff",
        b"\xef\xbb\xbf{}",
        '{"a":0,"a":1}',
        '{"a":{"b":1,"b":2}}',
        '{"a":NaN}',
        '{"a":1e999}',
        '{"a":9007199254740992}',
        '{"a":9007199254740993.0}',
        r'{"a":"\ud812"}',
        "[]",
        "{}{}",
    ],
)
def test_reject_ambiguous_json(raw):
    with pytest.raises(Invalid):
        loads(raw)


@pytest.mark.parametrize(
    "verb,content",
    [
        ("outcome", dict(status="completed", outcome_id="ok", refs=["k"], sequence=True, data={})),
        (
            "outcome",
            dict(status="accepted", outcome_id="ok", refs=["k"], sequence=1, data={"text": "ok"}),
        ),
        (
            "outcome",
            dict(
                status="rejected", outcome_id="ok", refs=["k", "m"], sequence=0, data={"text": "ok"}
            ),
        ),
        ("event", dict(event_id="id", name="test", revision="1", refs=["k", "k"], data={})),
        ("action", dict(name="test", action_id="id", params={}, intent="test")),
        (
            "action",
            dict(name="test", action_id="id", revision="1", params={}, intent="test", unknown=True),
        ),
    ],
)
def test_invalid_envelopes(verb, content):
    with pytest.raises(Invalid):
        Packet.create("reader", "room", "message", verb, content).encode()


def test_capability_contracts_are_immutable_and_offline():
    r = RemoteCatalog()
    query = dict(kind="tool", name="inspect", revision="2")
    r.learn("one", query, {"contract": SPEC})
    with pytest.raises(Invalid, match="revision_conflict"):
        r.learn("one", query, {"contract": {**SPEC, "description": "different"}})
    with pytest.raises(Invalid, match="mismatched_capability"):
        r.learn("one", {**query, "revision": "1"}, {"contract": SPEC})
    with pytest.raises(Invalid, match="invalid_schema"):
        check({}, {"type": "object", "$ref": "https://example.invalid/forbidden"})
    with pytest.raises(Invalid):
        Catalog([Tool(SPEC, print), Tool(SPEC, print)])
    with pytest.raises(Invalid):
        Catalog(
            [], [Event(dict(name="x", revision="1", description="x", direction="emits"), print)]
        )


async def test_discovery_filters_both_queries_without_mutating_local_bindings():
    from star_world_protocol import Interaction

    class Provider(Interaction):
        async def send(self, packet):
            self.reply = packet.content

    event = dict(name="signal", revision="1", description="Signal", direction="emits")
    allowed = {"reader"}
    catalog = Catalog(
        [Tool(SPEC, print)],
        [Event(event), Event({**event, "direction": "accepts"})],
        visible=lambda sender, entry: (
            sender in allowed and entry.spec.get("direction") != "accepts"
        ),
    )
    provider = Provider(identity="room", executor=Executor(catalog))

    async def query(sender, **selector):
        content = dict(request_id="q", method="get" if selector else "list", input=selector)
        await provider.dispatch(Packet.create(sender, "room", "capability", "request", content))
        return provider.reply

    selector = dict(kind="event", name="signal", revision="1", direction="emits")
    assert (await query("reader"))["output"] == {"tools": [SPEC], "events": [event]}
    assert (await query("reader", **selector))["output"] == {"contract": event}
    unknown = await query("reader", **{**selector, "name": "unknown"})
    assert unknown["error"]["code"] == "capability_not_found"
    assert await query("reader", **{**selector, "direction": "accepts"}) == unknown
    assert (await query("guest"))["output"] == {"tools": [], "events": []}
    allowed.clear()
    assert await query("reader", **selector) == unknown
    assert catalog.binding(**selector).spec == event
    assert catalog.respond({"method": "list"}) == {"output": {"tools": [], "events": []}}


async def test_pushed_contracts_are_pinned_and_do_not_replace_prior_revisions():
    from star_world_protocol import Interaction

    class Visitor(Interaction):
        async def send(self, packet):
            pytest.fail("An already pinned schema must not need another request.")

    visitor = Visitor(identity="visitor")
    additions = {"tools": [SPEC], "events": []}
    visitor.remember_capabilities("room", additions)
    with pytest.raises(Invalid, match="duplicate_capability"):
        visitor.remember_capabilities("room", {"tools": [SPEC, SPEC], "events": []})
    with pytest.raises(Invalid, match="revision_conflict"):
        visitor.remember_capabilities(
            "room", {"tools": [{**SPEC, "description": "changed"}], "events": []}
        )
    assert await visitor.discover("room", "tool", "inspect", "2") == SPEC


async def collect(runtime, packet):
    items = []

    async def publish(item):
        items.append(item)

    await runtime.run(packet, publish)
    return items


async def test_atomic_rollback_and_receipt_survive_restart(tmp_path):
    db = sqlite3.connect(tmp_path / "ledger")
    db.execute("CREATE TABLE seen (identity TEXT)")

    def mutate(context, params):
        db.execute("INSERT INTO seen VALUES(?)", (context.sender,))
        if context.intent == "decline":
            raise RejectAction("declined")
        if context.intent == "invalid":
            return {"wrong": "shape"}
        return {"text": "committed"}

    def start():
        return Executor(Catalog([Tool(SPEC, mutate, atomic=True)]), db)

    try:
        first = await collect(start(), command())
        assert first[0]["status"] == "completed"
        db.close()
        db = sqlite3.connect(tmp_path / "ledger")
        assert await collect(start(), command()) == first
        with pytest.raises(Invalid, match="action_conflict"):
            await collect(start(), command(intent="other"))
        assert (await collect(start(), command("decliner", "decline")))[0]["status"] == "rejected"
        assert (await collect(start(), command("bad", "invalid")))[0]["status"] == "failed"
        assert db.execute("SELECT * FROM seen").fetchall() == [("reader",)]
    finally:
        db.close()


async def test_in_flight_replay_and_conflict():
    started, release = asyncio.Event(), asyncio.Event()
    invocations = 0

    async def handler(ctx, _):
        nonlocal invocations
        invocations += 1
        await ctx.accepted("working")
        started.set()
        await release.wait()
        raise RejectAction("too late")

    executor = Executor(Catalog([Tool(SPEC, handler)]))
    first = asyncio.create_task(collect(executor, command()))
    await started.wait()
    assert (await collect(executor, command()))[0]["status"] == "accepted"
    with pytest.raises(Invalid, match="action_conflict"):
        await collect(executor, command(intent="some other action"))
    release.set()
    history = await first
    assert [v["status"] for v in history] == ["accepted", "failed"]
    assert await collect(executor, command()) == history
    assert invocations == 1


async def test_schema_rejects_before_dispatch_and_cancellation_is_terminal():
    def handler(ctx, _):
        raise CancelAction("stopped")

    engine = Executor(Catalog([Tool(SPEC, handler)]))
    invalid = await collect(engine, command(params={"ignored": "not allowed"}))
    assert invalid[0]["status"] == "rejected"
    valid = await collect(engine, command(action_id="k2"))
    assert valid[0]["status"] == "cancelled"


async def test_reordered_terminal_waits_for_missing_progress():
    from star_world_protocol import ActionCall

    recorded = []
    call = ActionCall("act", SPEC, 0.5, lambda: recorded.append(1))

    def item(index, status):
        return dict(
            sequence=index,
            status=status,
            refs=["act"],
            outcome_id=str(index),
            data={"text": status},
        )

    call.accept(item(2, "completed"))
    call.accept(item(0, "accepted"))
    assert not recorded
    call.accept(item(1, "running"))
    assert [i["sequence"] async for i in call] == [0, 1, 2]
    assert recorded == [1]


async def test_outcome_types_are_preserved_on_duplicate_sequences():
    from star_world_protocol import ActionCall

    call = ActionCall("act", {**SPEC, "output_schema": {"type": "object"}}, 0.5, lambda: None)
    final = {
        "sequence": 1,
        "status": "completed",
        "refs": ["act"],
        "outcome_id": "done",
        "data": {"flag": True},
    }
    call.accept(final)
    with pytest.raises(Invalid, match="outcome_conflict"):
        call.accept({**final, "data": {"flag": 1}})
    call.accept(
        {
            **final,
            "sequence": 0,
            "status": "accepted",
            "outcome_id": "start",
            "data": {"text": "start"},
        }
    )
    assert (await call.result())["data"] == {"flag": True}
    call.accept(final)
    with pytest.raises(Invalid, match="terminal_conflict"):
        call.accept({**final, "sequence": 2, "outcome_id": "late"})


async def test_lost_receipt_is_never_declined_or_executed_again(tmp_path):
    from star_world_protocol import Interaction

    class Disconnected(Interaction):
        def __init__(self, executor):
            super().__init__(identity="room", executor=executor)
            self.writes = []

        async def send(self, packet):
            self.writes.append(packet)
            raise ConnectionError("lost")

    db = sqlite3.connect(tmp_path / "receipts")
    try:
        db.execute("CREATE TABLE applied (sender TEXT)")

        def apply(ctx, params):
            db.execute("INSERT INTO applied VALUES (?)", (ctx.sender,))
            return {"text": "done"}

        catalog = Catalog([Tool(SPEC, apply, atomic=True)])
        host = Disconnected(Executor(catalog, db))
        await host._handle(command())
        assert [w.verb for w in host.writes] == ["outcome"]
        assert host.writes[0].content["status"] == "completed"
        # A fresh executor can still answer a late replay after a catalog change.
        old = Executor(Catalog(), db)
        assert await collect(old, command()) == [host.writes[0].content]
        with pytest.raises(Invalid, match="action_conflict"):
            await collect(old, command(params={"different": True}))
        assert db.execute("SELECT * FROM applied").fetchall() == [("reader",)]
    finally:
        db.close()


async def test_atomic_output_that_exceeds_pb1_field_budget_rolls_back(tmp_path):
    from star_world_protocol.quic import Client, Target

    db = sqlite3.connect(tmp_path / "receipts")
    try:
        db.execute("CREATE TABLE applied (sender TEXT)")

        def mutate(ctx, _):
            db.execute("INSERT INTO applied VALUES (?)", (ctx.sender,))
            # Small as JSON, over 100,000 fields as a Protobuf Value array.
            return {"many": [1] * 50100}

        spec = {**SPEC, "output_schema": {"type": "object"}}
        executor = Executor(Catalog([Tool(spec, mutate, atomic=True)]), db)
        owner = Client(
            Target("localhost", 1234), identity="room", token="r", encoding="pb1", executor=executor
        )
        items = []

        async def sent(item):
            items.append(item)

        p = command()
        await executor.run(p, sent, validate=lambda item: owner._validate_outcome(p, item))
        assert [item["status"] for item in items] == ["failed"]
        assert await collect(executor, p) == items
        assert db.execute("SELECT * FROM applied").fetchall() == []
    finally:
        db.close()


async def test_full_stream_window_does_not_block_atomic_actions_or_duplicate_writes(tmp_path):
    db = sqlite3.connect(tmp_path / "replay.sqlite")
    db.execute("CREATE TABLE mutations (name TEXT)")

    def save(ctx, _):
        db.execute("INSERT INTO mutations VALUES (?)", (ctx.id,))
        return {"text": "saved"}

    engine = Executor(
        Catalog(
            [
                Tool(SPEC, lambda *_: {"text": "ok"}),
                Tool({**SPEC, "name": "save"}, save, atomic=True),
            ]
        ),
        db,
        max_records=1,
    )

    def write(identity):
        request = command(action_id=identity)
        return Packet.create(
            "reader", "room", "message", "action", {**request.content, "name": "save"}
        )

    try:
        read = await collect(engine, command())
        with pytest.raises(Invalid, match="resource_limit"):
            await collect(engine, command(action_id="more"))
        with pytest.raises(Invalid, match="action_conflict"):
            await collect(engine, write("key"))
        result = await collect(engine, write("w"))
        assert result[0]["status"] == "completed"
        assert await collect(engine, write("w")) == result
        assert await collect(engine, command()) == read
        with pytest.raises(Invalid, match="action_conflict"):
            await collect(engine, command(action_id="w"))
        assert db.execute("SELECT * FROM mutations").fetchall() == [("w",)]
    finally:
        db.close()


async def test_streams_cannot_spend_each_others_terminal_reservations():
    first, ready = asyncio.Event(), asyncio.Event()

    async def run(ctx, _):
        await ctx.accepted("queued")
        if ctx.id == "A":
            first.set()
            await ready.wait()
        return {"text": "large" * 5000}

    executor = Executor(Catalog([Tool(SPEC, run)]), max_bytes=18000)
    slow = asyncio.create_task(collect(executor, command(action_id="A")))
    await first.wait()
    try:
        fast = await collect(executor, command(action_id="B"))
    finally:
        ready.set()
    for records, identity in [(await slow, "A"), (fast, "B")]:
        assert [o["status"] for o in records] == ["accepted", "failed"]
        assert await collect(executor, command(action_id=identity)) == records


async def test_expiry_does_not_remove_active_work_and_cancellation_releases_capacity(monkeypatch):
    from types import SimpleNamespace

    from star_world_protocol.interaction import history

    clock = 10.0
    monkeypatch.setattr(history, "time", SimpleNamespace(monotonic=lambda: clock))
    entered = asyncio.Event()

    async def read(ctx, _):
        if ctx.id == "long":
            await ctx.accepted("waiting")
            entered.set()
            await asyncio.Event().wait()
        return {"text": ctx.id}

    executor = Executor(Catalog([Tool(SPEC, read)]), max_records=2, retention=10, max_bytes=18000)
    task = asyncio.create_task(collect(executor, command(action_id="long")))
    await entered.wait()
    try:
        await collect(executor, command(action_id="early"))
        clock += 11
        short = await collect(executor, command(action_id="later"))
        assert (await collect(executor, command(action_id="long")))[0]["status"] == "accepted"
        assert (await collect(executor, command(action_id="later"))) == short
        with pytest.raises(Invalid, match="resource_limit"):
            await collect(executor, command(action_id="extra"))
    finally:
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
    assert (await collect(executor, command(action_id="extra")))[0]["status"] == "completed"
