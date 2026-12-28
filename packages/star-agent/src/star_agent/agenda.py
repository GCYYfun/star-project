"""Durable work for a resident. Wait for models outside state transactions."""

import asyncio
import logging
import math
import sqlite3
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass

from star_world_protocol import Envelope, Interaction, Payload

from .delivery import OnFailure, Outbox

_log = logging.getLogger(__name__)


@dataclass(frozen=True)
class Job:
    id: str
    lane: str
    event: Envelope


type Commit = Callable[[], None]
type Plan = Callable[[Job], Awaitable[Commit]]


class PendingAction(Exception):
    """The active wake must be reconciled before processing another in this lane."""


class Agenda:
    """One per identity. Each lane runs in order, independent lanes can wait concurrently.

    Call schedule/send inside a DB transaction. A plan may await I/O but only its
    synchronous commit may change stored state. An interrupted plan can run again.
    """

    def __init__(
        self,
        db: sqlite3.Connection,
        identity: str,
        *,
        concurrency: int = 8,
        replay_window: float = 55,
    ):
        if concurrency < 1:
            raise ValueError("concurrency must be positive")
        self.db = db
        self.identity = identity
        self.concurrency = concurrency
        self._wake = asyncio.Event()
        self._running = False
        # executescript would implicitly commit another actor's open transaction.
        db.execute("""
            CREATE TABLE IF NOT EXISTS agenda (
                seq INTEGER PRIMARY KEY, actor TEXT NOT NULL, id TEXT NOT NULL,
                lane TEXT NOT NULL, due REAL NOT NULL, event TEXT NOT NULL,
                attempts INTEGER NOT NULL DEFAULT 0, UNIQUE(actor,id)
            )
        """)
        db.execute("CREATE INDEX IF NOT EXISTS due_jobs ON agenda(actor, due)")
        db.execute("""
            CREATE INDEX IF NOT EXISTS lane_jobs ON agenda(actor, lane, (attempts>0) DESC, due)
        """)
        self.outbox = Outbox(db, identity, replay_window=replay_window, concurrency=concurrency)

    def schedule(self, key: str, lane: str, body: Payload, *, when: float | None = None):
        due = time.time() if when is None else when
        if not math.isfinite(due):
            raise ValueError("invalid due time")
        event = Envelope.create(self.identity, self.identity, body)
        self.db.execute(
            "INSERT INTO agenda(actor,id,lane,due,event) VALUES(?,?,?,?,?) "
            "ON CONFLICT(actor,id) DO NOTHING",
            (self.identity, key, lane, due, event.model_dump_json()),
        )
        self._wake.set()

    def send(self, to: str, body: Payload, *, reply_to: str | None = None):
        event = Envelope.create(self.identity, to, body, reply_to=reply_to)
        self.outbox.enqueue(event)

    async def _execute(self, job: Job, plan: Plan, busy: set[str]):
        try:
            apply = await plan(job)
            with self.db:
                deleted = self.db.execute(
                    "DELETE FROM agenda WHERE actor=? AND id=?", (self.identity, job.id)
                )
                if deleted.rowcount:
                    apply()
        except Exception as exc:
            if not isinstance(exc, PendingAction):
                _log.error("agenda %s failed (%s), retrying", self.identity, type(exc).__name__)
            with self.db:
                self.db.execute(
                    "UPDATE agenda SET attempts=attempts+1,due=?+min(60,1<<min(attempts,6)) "
                    "WHERE actor=? AND id=?",
                    (time.time(), self.identity, job.id),
                )
        finally:
            busy.discard(job.lane)
            self._wake.set()

    async def work(self, plan: Plan):
        busy: set[str] = set()
        async with asyncio.TaskGroup() as group:
            while True:
                self._wake.clear()
                if len(busy) >= self.concurrency:
                    await self._wake.wait()
                    continue
                # Keep a failed job at its lane's head during retry backoff.
                # Other lanes remain available, including newly scheduled work.
                rows = self.db.execute(
                    """SELECT id,lane,due,event FROM agenda AS a
                       WHERE a.actor=? AND a.seq=(
                           SELECT seq FROM agenda
                           WHERE actor=a.actor AND lane=a.lane
                           ORDER BY (attempts>0) DESC,due,seq LIMIT 1
                       )
                       ORDER BY a.due,a.seq LIMIT ?""",
                    (self.identity, self.concurrency),
                ).fetchall()
                delay = None
                for key, lane, due, raw in rows:
                    if len(busy) >= self.concurrency:
                        break
                    if lane in busy:
                        continue
                    if (remaining := due - time.time()) > 0:
                        delay = remaining
                        break
                    busy.add(lane)
                    job = Job(key, lane, Envelope.model_validate_json(raw))
                    group.create_task(self._execute(job, plan, busy))
                try:
                    async with asyncio.timeout(delay):
                        await self._wake.wait()
                except TimeoutError:
                    pass

    async def run(self, peer: Interaction, plan: Plan, *, on_failure: OnFailure | None = None):
        """Work for the lifetime of one SWP session. Reuse this agenda upon reconnect."""
        if peer.identity != self.identity:
            raise ValueError("wrong peer")
        if self._running:
            raise RuntimeError("agenda already running")
        self._running = True
        try:
            async with asyncio.TaskGroup() as group:
                incoming = group.create_task(self.work(plan))
                outgoing = group.create_task(self.outbox.forward(peer, on_failure=on_failure))
                try:
                    await peer.wait_closed()
                finally:
                    incoming.cancel()
                    outgoing.cancel()
        finally:
            self._running = False
