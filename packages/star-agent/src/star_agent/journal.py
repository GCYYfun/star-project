"""Storage boundary. The runtime owns serialization and the lifetime of the journal."""

import sqlite3
from pathlib import Path
from typing import Protocol

type Key = tuple[str, str, str]  # agent, sender, event ID


class Journal(Protocol):
    def load(self, identity: str) -> str | None: ...
    def lookup(self, key: Key) -> bytes | None: ...
    def commit(self, key: Key, state: str, effects: bytes) -> None:
        """Store both values atomically, before the first send."""
        ...

    def complete(self, key: Key) -> None: ...
    def close(self) -> None: ...


class SQLiteJournal:
    def __init__(self, path: str | Path = ":memory:"):
        self._db = sqlite3.connect(path)
        self._db.executescript("""
            CREATE TABLE IF NOT EXISTS memory (agent TEXT PRIMARY KEY, state TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS decisions (
                agent TEXT, sender TEXT, event_id TEXT, effects BLOB,
                PRIMARY KEY (agent,sender,event_id)
            );
        """)

    def load(self, identity: str) -> str | None:
        row = self._db.execute("SELECT state FROM memory WHERE agent=?", (identity,)).fetchone()
        return row[0] if row else None

    def lookup(self, key: Key) -> bytes | None:
        row = self._db.execute(
            "SELECT effects FROM decisions WHERE agent=? AND sender=? AND event_id=?", key
        ).fetchone()
        return row[0] if row else None

    def commit(self, key: Key, state: str, effects: bytes) -> None:
        with self._db:
            self._db.execute("INSERT OR REPLACE INTO memory VALUES(?,?)", (key[0], state))
            self._db.execute("INSERT INTO decisions VALUES(?,?,?,?)", (*key, effects))

    def complete(self, key: Key) -> None:
        # The Hub retains the receipt after ACK. Only unconfirmed work needs a retry log.
        with self._db:
            self._db.execute("DELETE FROM decisions WHERE agent=? AND sender=? AND event_id=?", key)

    def close(self) -> None:
        self._db.close()
