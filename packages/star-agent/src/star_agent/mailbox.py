"""Optional compatibility layer for the isolated mailbox example."""

import asyncio
from collections.abc import Awaitable, Callable
from contextlib import AbstractContextManager
from dataclasses import dataclass

from pydantic import BaseModel, TypeAdapter
from star_model import Model
from star_world_protocol import Envelope, Payload, mailbox

from .agenda import Agenda as BaseAgenda
from .agenda import Plan
from .journal import Journal, SQLiteJournal


@dataclass(frozen=True)
class Send:
    to: str
    body: Payload


type Behavior[S: BaseModel] = Callable[[S, Envelope, Model], Awaitable[list[Send]]]
_effects = TypeAdapter(list[Envelope])


class Agent[S: BaseModel](AbstractContextManager):
    """Each decision receives an isolated state copy. The agent owns its journal."""

    def __init__(
        self,
        identity: str,
        initial: S,
        behavior: Behavior[S],
        model: Model,
        *,
        journal: Journal | None = None,
    ):
        self.identity = identity
        self._behavior = behavior
        self._model = model
        self._schema = type(initial)
        self._initial = initial.model_dump_json()
        self._journal = journal if journal is not None else SQLiteJournal()
        self._lock = asyncio.Lock()

    @property
    def state(self) -> S:
        return self._schema.model_validate_json(self._journal.load(self.identity) or self._initial)

    async def decide(self, event: Envelope) -> list[Envelope]:
        if event.to != self.identity:
            raise ValueError("event addressed to another identity")
        key = (self.identity, event.sender, event.id)
        async with self._lock:
            cached = self._journal.lookup(key)
            if cached is not None:
                return _effects.validate_json(cached)
            state = self.state
            responses = await self._behavior(state, event, self._model)
            effects = [
                Envelope.create(self.identity, item.to, item.body, reply_to=event.id)
                for item in responses
            ]
            snapshot = state.model_dump_json()
            self._schema.model_validate_json(snapshot)
            self._journal.commit(key, snapshot, _effects.dump_json(effects))
            return effects

    async def step(self, peer: mailbox.Client) -> None:
        if peer.identity != self.identity:
            raise ValueError("wrong peer for agent")
        event = await peer.receive()
        for effect in await self.decide(event):
            await peer.send(effect)
        await peer.ack(event)
        self._journal.complete((self.identity, event.sender, event.id))

    async def run(self, peer: mailbox.Client) -> None:
        while True:
            await self.step(peer)

    def __exit__(self, *exc):
        self._journal.close()


class MailboxAgenda(BaseAgenda):
    def __init__(self, db, identity, **options):
        super().__init__(db, identity, **options)
        self._outgoing = self.outbox.changed
        db.execute("""
            CREATE TABLE IF NOT EXISTS processed (
                actor TEXT, sender TEXT, id TEXT, PRIMARY KEY(actor, sender, id)
            )
        """)

    async def receive(self, peer: mailbox.Client, react: Callable[[Envelope], None]):
        """Small deterministic reactions. Slow processing belongs on the agenda."""
        if peer.identity != self.identity:
            raise ValueError("wrong peer")
        while True:
            event = await peer.receive()
            if event.to != self.identity:
                raise ValueError("wrong recipient")
            key = (self.identity, event.sender, event.id)
            with self.db:
                new = self.db.execute("INSERT OR IGNORE INTO processed VALUES(?,?,?)", key)
                if new.rowcount:
                    react(event)
            await peer.ack(event)
            with self.db:
                self.db.execute("DELETE FROM processed WHERE actor=? AND sender=? AND id=?", key)

    async def flush(self, deliver: Callable[[Envelope], Awaitable[object]]):
        """A transport confirms delivery only after durable processing by the peer.
        A retry reuses the logical ID stored with the original effect.
        """
        while True:
            self._outgoing.clear()
            row = self.db.execute(
                "SELECT seq,body FROM outbox WHERE actor=? ORDER BY seq LIMIT 1", (self.identity,)
            ).fetchone()
            if not row:
                await self._outgoing.wait()
                continue
            try:
                await deliver(Envelope.model_validate_json(row[1]))
            except TimeoutError:
                await asyncio.sleep(0.2)
                continue
            except mailbox.RouteError as exc:
                if str(exc) != "mailbox_full":
                    raise
                await asyncio.sleep(0.25)
                continue
            with self.db:
                self.db.execute("DELETE FROM outbox WHERE seq=?", (row[0],))

    async def run_mailbox(
        self, peer: mailbox.Client, react: Callable[[Envelope], None], plan: Plan
    ):
        if peer.identity != self.identity:
            raise ValueError("wrong peer")
        async with asyncio.TaskGroup() as group:
            group.create_task(self.receive(peer, react))
            group.create_task(self.flush(peer.send))
            group.create_task(self.work(plan))
