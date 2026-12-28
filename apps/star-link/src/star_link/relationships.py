"""Contacts, consent, and a private shared timeline across client surfaces."""

import sqlite3
import time
from dataclasses import asdict, dataclass
from typing import Literal
from uuid import uuid4

from pydantic import Field
from star_world_protocol import Payload

from .notes import Notebook
from .timeline import History, Page, read


class Meet(Payload):
    kind = "link.meet.v1"


class ContactChange(Payload):
    kind = "link.contact.v1"
    linked: bool


class Say(Payload):
    kind = "link.say.v1"
    text: str = Field(min_length=1, max_length=1000)
    opt_in: bool = False


class Changed(Payload):
    kind = "link.changed.v1"
    error: str = ""


@dataclass(frozen=True)
class Contact:
    id: str
    name: str
    title: str
    bio: str


@dataclass(frozen=True)
class Relationship:
    met: bool = False
    linked: bool = False
    enabled: bool = False


class RelationshipStore:
    def __init__(self, db: sqlite3.Connection):
        self.db = db
        db.executescript("""
            CREATE TABLE IF NOT EXISTS relations (
                owner TEXT, contact TEXT, met INTEGER, linked INTEGER, enabled INTEGER,
                PRIMARY KEY(owner,contact));
            CREATE TABLE IF NOT EXISTS timeline (
                seq INTEGER PRIMARY KEY, id TEXT UNIQUE, owner TEXT, contact TEXT, mine INTEGER,
                content TEXT, source TEXT, at INTEGER);
            CREATE INDEX IF NOT EXISTS private_thread ON timeline(owner,contact,seq);
            CREATE TABLE IF NOT EXISTS memories (
                owner TEXT, contact TEXT, fact TEXT, content TEXT,
                PRIMARY KEY(owner,contact,fact));
        """)

        self.notes = Notebook(db)

    def context(self, owner: str, contact: str, *, limit: int = 12):
        """Messages eligible for a prompt after the latest explicit forgetting."""
        rows = self.db.execute(
            """SELECT id,mine,content FROM timeline
                WHERE owner=? AND contact=? AND seq>coalesce(
                (SELECT after_seq FROM context_floor WHERE owner=? AND contact=?),0)
                ORDER BY seq DESC LIMIT ?""",
            (owner, contact, owner, contact, limit),
        ).fetchall()
        return [dict(id=key, mine=bool(mine), text=text) for key, mine, text in reversed(rows)]

    def relation(self, owner: str, contact: str) -> Relationship:
        row = self.db.execute(
            "SELECT met,linked,enabled FROM relations WHERE owner=? AND contact=?", (owner, contact)
        ).fetchone()
        return Relationship(*map(bool, row)) if row else Relationship()

    def update(
        self,
        owner: str,
        contact: str,
        *,
        met: bool | None = None,
        linked: bool | None = None,
        enabled: bool | None = None,
    ):
        before = self.relation(owner, contact)
        self.db.execute(
            "INSERT OR REPLACE INTO relations VALUES(?,?,?,?,?)",
            (
                owner,
                contact,
                before.met if met is None else met,
                before.linked if linked is None else linked,
                before.enabled if enabled is None else enabled,
            ),
        )

    def describe(self, owner: str, contact: Contact, activity: str):
        return {**asdict(contact), **asdict(self.relation(owner, contact.id)), "activity": activity}

    def append(
        self,
        owner: str,
        contact: str,
        text: str,
        source: Literal["game", "link", "system"],
        *,
        mine: bool = False,
    ) -> str:
        key = uuid4().hex
        self.db.execute(
            "INSERT INTO timeline(id,owner,contact,mine,content,source,at) VALUES(?,?,?,?,?,?,?)",
            (key, owner, contact, mine, text, source, time.time_ns() // 1000000),
        )
        return key

    def page(self, owner: str, query: History) -> Page:
        return read(self.db, owner, query)

    def history(self, owner: str, contact: str | None = None, *, limit: int = 200):
        rows = self.db.execute(
            "SELECT id,contact,mine,content,source,at FROM timeline "
            "WHERE owner=? AND (? IS NULL OR contact=?) ORDER BY seq DESC LIMIT ?",
            (owner, contact, contact, limit),
        ).fetchall()
        return [
            dict(id=i, contact=c, mine=bool(m), text=t, source=s, time=at)
            for i, c, m, t, s, at in reversed(rows)
        ]

    def remember(self, owner: str, contact: str, fact: str, content: str):
        self.db.execute(
            "INSERT OR REPLACE INTO memories VALUES(?,?,?,?)", (owner, contact, fact, content)
        )

    def recall(self, owner: str, contact: str) -> dict[str, str]:
        return dict(
            self.db.execute(
                "SELECT fact,content FROM memories WHERE owner=? AND contact=?", (owner, contact)
            )
        )


# Preserve the original Link SDK name for existing clients.
Directory = RelationshipStore
