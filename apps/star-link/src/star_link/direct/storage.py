"""Private Link tables. Temporary encounter validity is always queried from its issuer."""

import sqlite3


def initialize(db: sqlite3.Connection) -> None:
    db.executescript("""
        CREATE TABLE IF NOT EXISTS dm_threads (
            id TEXT PRIMARY KEY, first TEXT NOT NULL, second TEXT NOT NULL,
            revision INTEGER NOT NULL, state TEXT NOT NULL, encounter TEXT,
            requester TEXT, latest INTEGER NOT NULL DEFAULT 0,
            saved INTEGER NOT NULL DEFAULT 0,
            UNIQUE(first,second), CHECK(first < second)
        );
        CREATE TABLE IF NOT EXISTS dm_members (
            thread TEXT NOT NULL REFERENCES dm_threads(id), owner TEXT NOT NULL,
            name TEXT NOT NULL, agent INTEGER NOT NULL, floor INTEGER NOT NULL DEFAULT 1,
            blocked INTEGER NOT NULL DEFAULT 0, proactive INTEGER NOT NULL DEFAULT 0,
            seen INTEGER NOT NULL DEFAULT 0, since INTEGER NOT NULL DEFAULT 1,
            PRIMARY KEY(thread,owner)
        );
        CREATE INDEX IF NOT EXISTS dm_parties ON dm_members(owner,thread);
        CREATE TABLE IF NOT EXISTS dm_messages (
            id TEXT PRIMARY KEY, thread TEXT NOT NULL REFERENCES dm_threads(id),
            position INTEGER NOT NULL, author TEXT NOT NULL, send_id TEXT NOT NULL,
            text TEXT NOT NULL, reply_to TEXT, committed_at INTEGER NOT NULL,
            UNIQUE(thread,position), UNIQUE(author,send_id)
        );
        CREATE INDEX IF NOT EXISTS dm_replies ON dm_messages(thread,reply_to);
        CREATE TABLE IF NOT EXISTS dm_encounters (
            encounter TEXT PRIMARY KEY, thread TEXT NOT NULL REFERENCES dm_threads(id)
        );
        CREATE TABLE IF NOT EXISTS dm_changes (
            seq INTEGER NOT NULL, owner TEXT NOT NULL, thread TEXT NOT NULL,
            revision INTEGER NOT NULL, kind TEXT NOT NULL, position INTEGER,
            PRIMARY KEY(owner,seq)
        );
        CREATE TABLE IF NOT EXISTS dm_progress (
            owner TEXT NOT NULL, consumer TEXT NOT NULL, seq INTEGER NOT NULL,
            PRIMARY KEY(owner,consumer)
        );
        CREATE TABLE IF NOT EXISTS dm_settings (
            id INTEGER PRIMARY KEY CHECK(id=1), cursor_key BLOB NOT NULL
        );
        INSERT OR IGNORE INTO dm_settings VALUES (1,randomblob(32));
    """)


def query(db: sqlite3.Connection, statement: str, params: tuple = ()) -> sqlite3.Cursor:
    # Other services sharing this connection use tuple rows.
    cursor = db.cursor()
    cursor.row_factory = sqlite3.Row
    return cursor.execute(statement, params)
