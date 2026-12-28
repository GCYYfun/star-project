"""Human-controlled, contact-scoped notes. Public activity never contains a note."""

import re
import sqlite3
import time
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field
from star_world_protocol import Payload


class ReadNotes(Payload):
    kind = "link.notes.v1"
    contact: str = Field(min_length=1, max_length=96)


class Remember(Payload):
    kind = "link.remember.v1"
    contact: str = Field(min_length=1, max_length=96)
    text: str = Field(min_length=1, max_length=1000)


class Forget(Payload):
    kind = "link.forget.v1"
    contact: str = Field(min_length=1, max_length=96)
    note_id: str = Field(min_length=1, max_length=96)


class Note(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, frozen=True)
    id: str
    text: str
    saved: int


class Notes(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, frozen=True)
    entries: list[Note]
    capacity: int


def _terms(text: str) -> set[str]:
    # Keep whole Latin words and overlapping pairs for unsegmented text.
    tokens = set()
    for term in re.findall(r"[a-z0-9]+|[\u3400-\u9fff]+", text.casefold()):
        if term.isascii() or len(term) < 3:
            tokens.add(term)
        else:
            tokens.update(term[i : i + 2] for i in range(len(term) - 1))
    return tokens


class Notebook:
    """Use the caller's transaction for save, forget and any associated timeline operation."""

    capacity = 32

    def __init__(self, db: sqlite3.Connection):
        self.db = db
        db.execute("""CREATE TABLE IF NOT EXISTS contact_notes (
            seq INTEGER PRIMARY KEY,id TEXT UNIQUE NOT NULL,owner TEXT NOT NULL,contact TEXT NOT NULL,
            text TEXT NOT NULL,saved INTEGER NOT NULL,UNIQUE(owner,contact,text))""")
        db.execute("CREATE INDEX IF NOT EXISTS private_notes ON contact_notes(owner,contact,seq)")
        db.execute("""CREATE TABLE IF NOT EXISTS context_floor (
            owner TEXT,contact TEXT,after_seq INTEGER NOT NULL,PRIMARY KEY(owner,contact))""")

    def read(self, owner: str, contact: str) -> Notes:
        rows = self.db.execute(
            "SELECT id,text,saved FROM contact_notes WHERE owner=? AND contact=? ORDER BY seq DESC",
            (owner, contact),
        )
        return Notes(
            entries=[Note(id=key, text=text, saved=at) for key, text, at in rows],
            capacity=self.capacity,
        )

    def save(self, owner: str, contact: str, text: str) -> bool:
        value = text.strip()
        if not value or len(value) > 1000:
            raise ValueError("invalid_note")
        current = self.read(owner, contact)
        if any(note.text == value for note in current.entries):
            return True
        if len(current.entries) >= self.capacity:
            return False
        self.db.execute(
            "INSERT INTO contact_notes(id,owner,contact,text,saved) VALUES(?,?,?,?,?)",
            (uuid4().hex, owner, contact, value, time.time_ns() // 1_000_000),
        )
        return True

    def forget(self, owner: str, contact: str, note_id: str) -> bool:
        if not self.db.execute(
            "DELETE FROM contact_notes WHERE owner=? AND contact=? AND id=?",
            (owner, contact, note_id),
        ).rowcount:
            return False
        # A recent answer might repeat the removed note. Exclude the whole former
        # conversation from subsequent prompts, while retaining visible chat history.
        self.db.execute(
            """INSERT OR REPLACE INTO context_floor(owner,contact,after_seq)
            SELECT ?,?,coalesce(max(seq),0) FROM timeline WHERE owner=? AND contact=?""",
            (owner, contact, owner, contact),
        )
        return True

    def relevant(self, owner: str, contact: str, question: str) -> list[str]:
        query = _terms(question)
        notes = self.read(owner, contact).entries
        ranked = sorted(notes, key=lambda note: len(query & _terms(note.text)), reverse=True)
        return [note.text for note in ranked[:4]]
