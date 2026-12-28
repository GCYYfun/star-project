"""Durable SWP commands. Preserve order per recipient without blocking unrelated peers."""

import asyncio
import math
import sqlite3
import time
from collections.abc import Callable
from dataclasses import dataclass

from star_world_protocol import DeliveryError, Envelope, Interaction, Invalid, RemoteError, version


@dataclass(frozen=True, slots=True)
class Failure:
    event: Envelope
    status: str
    attempts: int
    at: float


type OnFailure = Callable[[Failure], None]


class Outbox:
    def __init__(
        self, db: sqlite3.Connection, actor: str, *, replay_window: float, concurrency: int
    ):
        if not math.isfinite(replay_window) or replay_window < 0:
            raise ValueError("invalid replay window")
        self.db = db
        self.actor = actor
        self.window = replay_window
        self.concurrency = concurrency
        self.changed = asyncio.Event()
        self._install()

    def _install(self):
        db = self.db
        db.execute("""CREATE TABLE IF NOT EXISTS outbox (
            seq INTEGER PRIMARY KEY, actor TEXT NOT NULL, body TEXT NOT NULL,
            destination TEXT, attempts INTEGER NOT NULL DEFAULT 0,
            due REAL NOT NULL DEFAULT 0, started REAL
        )""")
        # Old, unconfirmed local commands have no verifiable first attempt time.
        # Keep them for reconciliation instead of blindly resending a side effect.
        columns = {row[1] for row in db.execute("PRAGMA table_info(outbox)")}
        if "destination" not in columns:
            db.execute("SAVEPOINT upgrade_outbox")
            try:
                db.execute("ALTER TABLE outbox ADD COLUMN destination TEXT")
                db.execute("ALTER TABLE outbox ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0")
                db.execute("ALTER TABLE outbox ADD COLUMN due REAL NOT NULL DEFAULT 0")
                db.execute("ALTER TABLE outbox ADD COLUMN started REAL")
                db.execute("UPDATE outbox SET destination=json_extract(body,'$.to'), started=0")
            except Exception:
                db.execute("ROLLBACK TO upgrade_outbox")
                raise
            finally:
                db.execute("RELEASE upgrade_outbox")
        db.execute("CREATE INDEX IF NOT EXISTS outbox_target ON outbox(actor,destination,seq)")
        db.execute("""CREATE TABLE IF NOT EXISTS failed_commands (
            seq INTEGER PRIMARY KEY, actor TEXT NOT NULL, body TEXT NOT NULL,
            status TEXT NOT NULL, attempts INTEGER NOT NULL, at REAL NOT NULL
        )""")
        db.execute("CREATE INDEX IF NOT EXISTS command_review ON failed_commands(actor,seq)")

    def enqueue(self, event: Envelope):
        if event.sender != self.actor:
            raise ValueError("wrong identity")
        self.db.execute(
            "INSERT INTO outbox(actor,body,destination) VALUES(?,?,?)",
            (self.actor, event.model_dump_json(), event.to),
        )
        self.changed.set()

    def failures(self, limit: int = 20) -> list[Failure]:
        if not 1 <= limit <= 256:
            raise ValueError("invalid history window")
        rows = self.db.execute(
            "SELECT body,status,attempts,at FROM failed_commands WHERE actor=? ORDER BY seq DESC LIMIT ?",
            (self.actor, limit),
        )
        return [
            Failure(Envelope.model_validate_json(raw), status, n, at) for raw, status, n, at in rows
        ]

    def _finish(
        self, seq: int, event: Envelope, status: str, attempts: int, notify: OnFailure | None
    ):
        with self.db:
            if not self.db.execute(
                "DELETE FROM outbox WHERE seq=? AND actor=?", (seq, self.actor)
            ).rowcount:
                return
            if status == "completed":
                return
            failure = Failure(event, status, attempts, time.time())
            self.db.execute(
                "INSERT INTO failed_commands(actor,body,status,attempts,at) VALUES(?,?,?,?,?)",
                (self.actor, event.model_dump_json(), status, attempts, failure.at),
            )
            self.db.execute(
                """DELETE FROM failed_commands WHERE actor=? AND seq<=(
                    SELECT seq FROM failed_commands WHERE actor=? ORDER BY seq DESC LIMIT 1 OFFSET 256
                )""",
                (self.actor, self.actor),
            )
            if notify:
                notify(failure)

    async def _attempt(self, peer, row, busy, notify):
        seq, destination, body, attempts, _, started = row
        try:
            event = Envelope.model_validate_json(body)
            now = time.time()
            if started is not None and (
                started == 0 or now < started or now - started >= self.window
            ):
                self._finish(seq, event, "expired", attempts, notify)
                return
            # Debit first. Cancellation or process loss after this point is ambiguous.
            with self.db:
                self.db.execute(
                    """UPDATE outbox SET started=coalesce(started,?),attempts=attempts+1
                        WHERE seq=? AND actor=?""",
                    (now, seq, self.actor),
                )
            try:
                outcome = await peer.call(
                    destination, *version(event.kind), "dispatch", event.data, action_id=event.id
                )
                status = outcome["status"]
            except (DeliveryError, RemoteError, ConnectionError, TimeoutError):
                backoff = min(30, 0.2 * 2 ** min(attempts, 8))
                cutoff = (started if started is not None else now) + self.window
                with self.db:
                    self.db.execute(
                        "UPDATE outbox SET due=? WHERE seq=? AND actor=?",
                        (min(time.time() + backoff, cutoff), seq, self.actor),
                    )
                return
            except Invalid:
                status = "invalid_contract"
            self._finish(seq, event, status, attempts + 1, notify)
        finally:
            busy.discard(destination)
            self.changed.set()

    async def forward(self, peer: Interaction, *, on_failure: OnFailure | None = None):
        if peer.identity != self.actor:
            raise ValueError("wrong identity")
        busy: set[str] = set()
        async with asyncio.TaskGroup() as group:
            while True:
                self.changed.clear()
                rows = self.db.execute(
                    """SELECT seq,destination,body,attempts,due,started FROM outbox AS q
                       WHERE q.actor=? AND q.seq=(
                           SELECT min(seq) FROM outbox WHERE actor=q.actor AND destination=q.destination
                       ) ORDER BY due,seq LIMIT ?""",
                    (self.actor, self.concurrency),
                ).fetchall()
                wait = None
                for row in rows:
                    if len(busy) >= self.concurrency:
                        break
                    target = row[1]
                    if target in busy:
                        continue
                    if (delay := row[4] - time.time()) > 0:
                        wait = delay
                        break
                    busy.add(target)
                    group.create_task(self._attempt(peer, row, busy, on_failure))
                try:
                    async with asyncio.timeout(wait):
                        await self.changed.wait()
                except TimeoutError:
                    pass
