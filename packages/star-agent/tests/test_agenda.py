import asyncio
import sqlite3
import time
from contextlib import asynccontextmanager, closing

import pytest
from star_agent import Agenda, Job
from star_agent.mailbox import MailboxAgenda
from star_world_protocol import Envelope, Payload


class Note(Payload):
    kind = "test.note.v1"
    text: str


class Peer:
    """Assert that network I/O never happens inside the shared SQLite transaction."""

    def __init__(self, db, identity):
        self.db = db
        self.identity = identity
        self.inbox = asyncio.Queue()
        self.sent = asyncio.Queue()
        self.acked = asyncio.Queue()

    async def receive(self):
        assert not self.db.in_transaction
        return await self.inbox.get()

    async def ack(self, event):
        assert not self.db.in_transaction
        self.acked.put_nowait(event)

    async def send(self, event):
        assert not self.db.in_transaction
        self.sent.put_nowait(event)


@asynccontextmanager
async def running(*loops):
    async with asyncio.timeout(3), asyncio.TaskGroup() as group:
        tasks = [group.create_task(loop) for loop in loops]
        try:
            yield
        finally:
            for task in tasks:
                task.cancel()


def unexpected(item):
    pytest.fail(f"unexpected delivery or job: {item!r}")


def test_new_actor_preserves_an_existing_transaction():
    with closing(sqlite3.connect(":memory:")) as db:
        keeper = Agenda(db, "keeper")
        with pytest.raises(RuntimeError, match="abort"), db:
            keeper.schedule("one", "chat", Note(text="pending"))
            Agenda(db, "assistant")
            raise RuntimeError("abort")
        assert not db.execute("SELECT 1 FROM agenda").fetchone()


async def test_lanes_allow_scheduled_work_and_incoming_events_during_inference():
    with closing(sqlite3.connect(":memory:")) as db:
        agenda = MailboxAgenda(db, "keeper", concurrency=2)
        peer = Peer(db, "keeper")
        started, release = asyncio.Event(), asyncio.Event()
        commits = asyncio.Queue()
        planned = []

        async def plan(job: Job):
            assert not db.in_transaction
            planned.append(job.id)
            if job.id == "first":
                started.set()
                await release.wait()

            def commit():
                assert db.in_transaction
                commits.put_nowait(job.id)

            return commit

        def react(event):
            assert db.in_transaction
            agenda.schedule("second", "chat", event.decode(Note))
            agenda.schedule("tick", "clock", Note(text="dusk"), when=time.time() + 0.02)

        with db:
            agenda.schedule("first", "chat", Note(text="question"))
            # A new earlier tick must interrupt the long wait on the same clock.
            agenda.schedule("tomorrow", "clock", Note(text="dawn"), when=time.time() + 3600)
        async with running(agenda.run_mailbox(peer, react, plan)):
            await started.wait()
            event = Envelope.create("human", "keeper", Note(text="next question"))
            peer.inbox.put_nowait(event)
            assert await peer.acked.get() == event
            assert await commits.get() == "tick"
            assert planned == ["first", "tick"]
            release.set()
            assert await commits.get() == "first"
            assert await commits.get() == "second"


async def test_interrupted_plan_resumes_with_original_job_after_restart(tmp_path):
    path = tmp_path / "jobs.db"
    started = asyncio.Queue()

    async def slow(job):
        started.put_nowait(job)
        await asyncio.Event().wait()

    with closing(sqlite3.connect(path)) as db:
        agenda = Agenda(db, "keeper")
        with db:
            agenda.schedule("one", "chat", Note(text="hello"))
            agenda.schedule("one", "chat", Note(text="duplicate"))
        async with running(agenda.work(slow)):
            original = await started.get()

    committed = asyncio.Queue()

    async def resume(job):
        return lambda: committed.put_nowait(job)

    with closing(sqlite3.connect(path)) as db:
        async with running(Agenda(db, "keeper").work(resume)):
            restored = await committed.get()
            assert restored == original
            assert restored.event.decode(Note).text == "hello"
            assert not db.execute("SELECT 1 FROM agenda").fetchone()


async def test_retry_rolls_back_outbox_and_preserves_lane_order():
    with closing(sqlite3.connect(":memory:")) as db:
        agenda = Agenda(db, "keeper")
        attempts = []
        finished = asyncio.Event()

        async def plan(job):
            attempts.append(job.id)

            def commit():
                agenda.send("human", job.event.decode(Note))
                if len(attempts) == 1:
                    raise RuntimeError("commit failed")
                if job.id == "second":
                    finished.set()

            return commit

        with db:
            for key in ["first", "second"]:
                agenda.schedule(key, "chat", Note(text=key), when=1)
        async with running(agenda.work(plan)):
            await finished.wait()
            assert attempts == ["first", "first", "second"]
            assert db.execute("SELECT COUNT(*) FROM outbox").fetchone() == (2,)


async def test_shared_connection_isolates_actors_and_wakes_outboxes():
    with closing(sqlite3.connect(":memory:")) as db:
        actors = [MailboxAgenda(db, "keeper"), MailboxAgenda(db, "assistant")]
        peers = [Peer(db, a.identity) for a in actors]
        by_id = {a.identity: a for a in actors}

        async def plan(job):
            actor = by_id[job.event.to]
            assert not db.in_transaction
            await asyncio.sleep(0)
            return lambda: actor.send("human", job.event.decode(Note))

        async with running(
            *(a.run_mailbox(p, unexpected, plan) for a, p in zip(actors, peers, strict=True))
        ):
            with db:
                for actor in actors:
                    actor.schedule("same", "chat", Note(text=actor.identity))
            for peer in peers:
                delivery = await peer.sent.get()
                assert delivery.sender == delivery.decode(Note).text == peer.identity
            assert not db.execute("SELECT 1 FROM outbox").fetchone()


async def test_unconfirmed_receive_and_send_reuse_effect_on_restart(tmp_path):
    path = tmp_path / "retry.db"
    event = Envelope.create("human", "keeper", Note(text="question"))
    reactions = []

    class Disconnect(Peer):
        async def ack(self, event):
            await super().ack(event)
            raise ConnectionError("lost ack")

        async def send(self, event):
            await super().send(event)
            raise ConnectionError("lost receipt")

    def react(incoming):
        reactions.append(incoming)
        agenda.send("human", Note(text="answer"), reply_to=incoming.id)

    with closing(sqlite3.connect(path)) as db:
        agenda = MailboxAgenda(db, "keeper")
        offline = Disconnect(db, "keeper")
        offline.inbox.put_nowait(event)
        with pytest.raises(ConnectionError, match="lost ack"):
            await agenda.receive(offline, react)
        with pytest.raises(ConnectionError, match="lost receipt"):
            await agenda.flush(offline.send)
        first = offline.sent.get_nowait()

    with closing(sqlite3.connect(path)) as db:
        agenda = MailboxAgenda(db, "keeper")
        peer = Peer(db, "keeper")
        peer.inbox.put_nowait(event)
        async with running(agenda.run_mailbox(peer, react, unexpected)):
            assert await peer.acked.get() == event
            assert await peer.sent.get() == first
            assert first.reply_to == event.id
            assert reactions == [event]
            for table in ("processed", "outbox"):
                assert not db.execute(f"SELECT 1 FROM {table}").fetchone()
