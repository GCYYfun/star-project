"""The directory owns this file. One process owns the transient bindings at a time."""

import fcntl
import sqlite3
from contextlib import closing, contextmanager
from pathlib import Path

_APPLICATION = 0x53544143

_SCHEMA = """
CREATE TABLE IF NOT EXISTS characters (
    subject_id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    name TEXT NOT NULL,
    allowed TEXT NOT NULL,
    generation INTEGER NOT NULL DEFAULT 0,
    epoch INTEGER NOT NULL DEFAULT 0,
    controller_digest BLOB UNIQUE,
    scopes TEXT,
    CHECK ((controller_digest IS NULL) = (scopes IS NULL))
);
CREATE TABLE IF NOT EXISTS character_modules (
    subject_id TEXT PRIMARY KEY REFERENCES characters(subject_id),
    allowed TEXT NOT NULL,
    generation INTEGER NOT NULL,
    granted TEXT NOT NULL
);
CREATE TEMP TABLE bindings (
    subject_id TEXT PRIMARY KEY,
    binding TEXT NOT NULL,
    peer_id TEXT UNIQUE NOT NULL,
    generation INTEGER NOT NULL,
    deadline REAL NOT NULL,
    expires_at INTEGER NOT NULL,
    epoch INTEGER,
    enabled TEXT,
    released INTEGER NOT NULL DEFAULT 0
);
"""


@contextmanager
def storage(path: Path):
    path = path.resolve()
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.with_name(path.name + ".lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise ValueError("Directory database is already in use") from None
        with closing(sqlite3.connect(path)) as db:
            db.row_factory = sqlite3.Row
            application = db.execute("PRAGMA application_id").fetchone()[0]
            version = db.execute("PRAGMA user_version").fetchone()[0]
            if (application, version) == (0, 0):
                if db.execute("SELECT 1 FROM sqlite_schema LIMIT 1").fetchone():
                    raise ValueError("Use a dedicated Directory database")
            elif (application, version) != (_APPLICATION, 1):
                raise ValueError("Unsupported Directory database")
            db.execute("PRAGMA foreign_keys=ON")
            db.executescript(
                f"BEGIN IMMEDIATE; PRAGMA application_id={_APPLICATION};"
                f"PRAGMA user_version=1;{_SCHEMA}COMMIT;"
            )
            yield db
