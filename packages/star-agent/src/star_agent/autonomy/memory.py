"""A journal of observable choices, not hidden model reasoning."""

import sqlite3

from .contracts import Budget, Turn


class Memory:
    def __init__(self, db: sqlite3.Connection, actor: str):
        self.db = db
        self.actor = actor
        db.execute("""CREATE TABLE IF NOT EXISTS agent_turns (
            seq INTEGER PRIMARY KEY, actor TEXT, ticket TEXT, pending INTEGER, record TEXT,
            UNIQUE(actor,ticket))""")
        db.execute("CREATE INDEX IF NOT EXISTS recent_turns ON agent_turns(actor,seq)")
        db.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS pending_turn ON agent_turns(actor) WHERE pending=1"
        )
        db.execute("CREATE TABLE IF NOT EXISTS deliberations (actor TEXT, at REAL)")
        db.execute("CREATE INDEX IF NOT EXISTS calls_by_actor ON deliberations(actor,at)")

    def reserve(self, now: float, budget: Budget):
        """Debit before making a paid call, even if interrupted or refused."""
        with self.db:
            self.db.execute("DELETE FROM deliberations WHERE at<=?", (now - 86400,))
            count, latest = self.db.execute(
                "SELECT count(*),max(at) FROM deliberations WHERE actor=?", (self.actor,)
            ).fetchone()
            if count >= budget.per_day:
                return "budget"
            if latest is not None and now - latest < budget.cooldown:
                return "cooldown"
            self.db.execute("INSERT INTO deliberations VALUES(?,?)", (self.actor, now))
        return None

    def save(self, record: Turn):
        with self.db:
            self.db.execute(
                """INSERT INTO agent_turns(actor,ticket,pending,record) VALUES(?,?,?,?)
                ON CONFLICT(actor,ticket) DO UPDATE SET pending=excluded.pending,record=excluded.record
                WHERE agent_turns.pending=1""",
                (
                    self.actor,
                    record.ticket,
                    int(record.status == "unknown"),
                    record.model_dump_json(),
                ),
            )
            self.db.execute(
                """DELETE FROM agent_turns WHERE actor=? AND pending=0 AND
                seq<=(SELECT seq FROM agent_turns WHERE actor=? ORDER BY seq DESC LIMIT 1 OFFSET 256)""",
                (self.actor, self.actor),
            )

    def current(self, ticket: str) -> Turn | None:
        row = self.db.execute(
            """SELECT record FROM agent_turns WHERE actor=? AND (ticket=? OR pending=1)
            ORDER BY pending DESC LIMIT 1""",
            (self.actor, ticket),
        ).fetchone()
        return Turn.model_validate_json(row[0]) if row else None

    def recent(self, limit: int) -> list[Turn]:
        if not 1 <= limit <= 256:
            raise ValueError("Invalid history window")
        rows = self.db.execute(
            "SELECT record FROM agent_turns WHERE actor=? ORDER BY seq DESC LIMIT ?",
            (self.actor, limit),
        )
        return [Turn.model_validate_json(raw) for (raw,) in rows]

    def usage(self, now: float):
        return self.db.execute(
            "SELECT count(*) FROM deliberations WHERE actor=? AND at>?", (self.actor, now - 86400)
        ).fetchone()[0]
