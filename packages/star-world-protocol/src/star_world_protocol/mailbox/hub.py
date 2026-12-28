"""Single-node durable mailboxes. One active reader per identity."""

import asyncio
import sqlite3
from collections import defaultdict
from contextlib import AbstractContextManager
from hashlib import sha256
from pathlib import Path

from ..events import Envelope

MAX_EVENT_BYTES = 64 * 1024


class RouteError(Exception):
    """An event or acknowledgement could not be accepted by the Hub."""


class Hub(AbstractContextManager):
    def __init__(self, path: str | Path = ":memory:", *, limit: int = 512):
        self._db = sqlite3.connect(path)
        self._limit = limit
        self._ready = defaultdict(asyncio.Event)
        self._db.executescript("""
            CREATE TABLE IF NOT EXISTS mailbox (
                seq INTEGER PRIMARY KEY, recipient TEXT NOT NULL, sender TEXT NOT NULL,
                id TEXT NOT NULL, digest BLOB NOT NULL, body TEXT,
                UNIQUE(sender, id)
            );
            CREATE INDEX IF NOT EXISTS pending ON mailbox(recipient, seq)
                WHERE body IS NOT NULL;
        """)

    def __exit__(self, *exc):
        self._db.close()

    def submit(self, event: Envelope) -> None:
        body = event.model_dump_json()
        raw = body.encode()
        if len(raw) > MAX_EVENT_BYTES:
            raise RouteError("event_too_large")
        digest = sha256(raw).digest()
        with self._db:
            prior = self._db.execute(
                "SELECT digest FROM mailbox WHERE sender=? AND id=?", (event.sender, event.id)
            ).fetchone()
            if prior:
                if prior[0] != digest:
                    raise RouteError("id_conflict")
                return
            count = self._db.execute(
                "SELECT count(*) FROM mailbox WHERE recipient=? AND body IS NOT NULL",
                (event.to,),
            ).fetchone()[0]
            if count >= self._limit:
                raise RouteError("mailbox_full")
            self._db.execute(
                "INSERT INTO mailbox(recipient,sender,id,digest,body) VALUES(?,?,?,?,?)",
                (event.to, event.sender, event.id, digest, body),
            )
        self._ready[event.to].set()

    async def next(self, recipient: str) -> Envelope:
        wake = self._ready[recipient]
        while True:
            wake.clear()
            row = self._db.execute(
                "SELECT body FROM mailbox WHERE recipient=? AND body IS NOT NULL ORDER BY seq LIMIT 1",
                (recipient,),
            ).fetchone()
            if row:
                return Envelope.model_validate_json(row[0])
            await wake.wait()

    def confirm(self, recipient: str, sender: str, event_id: str) -> None:
        # Drop delivered content while retaining a digest for retry detection.
        with self._db:
            changed = self._db.execute(
                "UPDATE mailbox SET body=NULL WHERE recipient=? AND sender=? AND id=?",
                (recipient, sender, event_id),
            )
            if not changed.rowcount:
                raise RouteError("unknown_delivery")

    def retire(self, recipient: str) -> None:
        """Forget a non-reusable, transient subscription, never a durable mailbox."""
        with self._db:
            self._db.execute("DELETE FROM mailbox WHERE recipient=?", (recipient,))
        self._ready.pop(recipient, None)
