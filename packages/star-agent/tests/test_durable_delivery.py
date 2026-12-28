"""Outbox fault tests. A delivery receipt refers to a single recipient and action id."""

import asyncio
import sqlite3
from contextlib import asynccontextmanager

import pytest
from star_agent import Agenda
from star_world_protocol import Envelope, OutcomeUnknown, Payload


class Notice(Payload):
    kind = "station.notice.v1"
    index: int


@pytest.fixture
def store(tmp_path):
    db = sqlite3.connect(tmp_path / "station.sqlite")
    yield db
    db.close()


class Peer:
    identity = "station"

    def __init__(self, db, handler):
        self.db = db
        self.handler = handler
        self.sent = asyncio.Queue()

    async def call(self, target, name, revision, intent, params, *, action_id):
        assert not self.db.in_transaction
        assert name == "station.notice" and revision == "1" and intent == "dispatch"
        self.sent.put_nowait((target, params["index"], action_id))
        return {"status": await self.handler(target, params["index"])}


@asynccontextmanager
async def running(agenda, peer, on_failure=None):
    async with asyncio.timeout(3), asyncio.TaskGroup() as group:
        task = group.create_task(agenda.outbox.forward(peer, on_failure=on_failure))
        try:
            yield
        finally:
            task.cancel()


async def test_head_of_line_is_per_destination_and_retry_reuses_the_same_action(store):
    pause = True

    async def receive(target, index):
        nonlocal pause
        if target == "phone" and pause:
            pause = False
            raise OutcomeUnknown("ack lost")
        return "completed"

    agenda = Agenda(store, "station", concurrency=2)
    peer = Peer(store, receive)
    with store:
        agenda.send("phone", Notice(index=1))
        agenda.send("phone", Notice(index=2))
        agenda.send("world", Notice(index=3))
    async with running(agenda, peer):
        first = await peer.sent.get()
        assert first[:2] == ("phone", 1)
        assert (await peer.sent.get())[:2] == ("world", 3)
        assert await peer.sent.get() == first
        assert (await peer.sent.get())[:2] == ("phone", 2)
    assert store.execute("SELECT COUNT(*) FROM outbox").fetchone() == (0,)


async def test_terminal_rejection_and_follow_up_commit_together(store):
    async def receive(target, index):
        return "rejected" if target == "world" else "completed"

    agenda = Agenda(store, "station")
    peer = Peer(store, receive)
    with store:
        agenda.send("world", Notice(index=1))

    def handle(failure):
        assert store.in_transaction
        assert failure.status == "rejected"
        assert failure.attempts == 1
        agenda.send("phone", Notice(index=2))

    async with running(agenda, peer, handle):
        first = await peer.sent.get()
        assert (await peer.sent.get())[:2] == ("phone", 2)
    [record] = Agenda(store, "station").outbox.failures()
    assert record.event.id == first[-1]
    assert not Agenda(store, "other").outbox.failures()


async def test_crash_after_submission_and_expiry_before_restart(store):
    entered = asyncio.Event()

    async def slow(*_):
        entered.set()
        await asyncio.Event().wait()

    actor = Agenda(store, "station", replay_window=0)
    peer = Peer(store, slow)
    with store:
        actor.send("world", Notice(index=8))
    async with running(actor, peer):
        await entered.wait()
    first = peer.sent.get_nowait()
    assert not store.in_transaction
    restored = Agenda(store, "station", replay_window=0)
    expired = asyncio.Queue()
    async with running(restored, peer, expired.put_nowait):
        result = await expired.get()
        assert result.status == "expired" and result.event.id == first[-1]
    assert peer.sent.empty()


async def test_old_commands_without_submission_time_are_preserved_for_review(store):
    store.execute("CREATE TABLE outbox(seq INTEGER PRIMARY KEY,actor TEXT,body TEXT)")
    old = Envelope.create("station", "world", Notice(index=1))
    with store:
        store.execute("INSERT INTO outbox VALUES(1,?,?)", ("station", old.model_dump_json()))
    first = Agenda(store, "station")
    assert not store.in_transaction
    peer = Peer(store, None)
    review = asyncio.Queue()
    async with running(first, peer, review.put_nowait):
        assert (await review.get()).event == old
    assert peer.sent.empty()
    assert Agenda(store, "station").outbox.failures()[0].status == "expired"
