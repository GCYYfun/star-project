"""Messaging contract shared by personal agents and Link clients."""

import sqlite3
from contextlib import AbstractContextManager
from pathlib import Path

from pydantic import Field
from star_world_protocol import Envelope, Payload, mailbox


class Text(Payload):
    kind = "link.text.v1"
    text: str = Field(min_length=1, max_length=4096)


class Permission(Payload):
    kind = "link.permission.v1"
    enabled: bool


class Status(Payload):
    kind = "link.status.v1"
    enabled: bool


class QueryStatus(Payload):
    kind = "link.status-query.v1"


class Inbox(AbstractContextManager):
    """Persist deliveries before ACK so a retry cannot create two inbox entries."""

    def __init__(self, path: str | Path = ":memory:"):
        self._db = sqlite3.connect(path)
        self._db.execute("""
            CREATE TABLE IF NOT EXISTS inbox (
                owner TEXT, sender TEXT, id TEXT, body TEXT, PRIMARY KEY(owner,sender,id)
            )
        """)

    async def receive(self, peer: mailbox.Client) -> Envelope:
        while True:
            event = await peer.receive()
            with self._db:
                saved = self._db.execute(
                    "INSERT OR IGNORE INTO inbox VALUES(?,?,?,?)",
                    (peer.identity, event.sender, event.id, event.model_dump_json()),
                )
            await peer.ack(event)
            if saved.rowcount:
                return event

    def history(self, owner: str, contact: str, *, limit: int = 40) -> list[Envelope]:
        if not 1 <= limit <= 500:
            raise ValueError("limit must be between 1 and 500")
        rows = self._db.execute(
            "SELECT body FROM inbox WHERE owner=? AND sender=? ORDER BY rowid DESC LIMIT ?",
            (owner, contact, limit),
        ).fetchall()
        return [Envelope.model_validate_json(row[0]) for row in reversed(rows)]

    def __exit__(self, *exc):
        self._db.close()
