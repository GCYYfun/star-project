"""Durable human review of an exact action, independent of the user interface.

Call mutations inside the host's SQLite transaction. Reviewers come from the
authenticated session. Never take their identity from a model's proposed input.
"""

import inspect
import math
import sqlite3
import time
from collections.abc import Callable
from typing import Literal
from uuid import uuid4

from .autonomy.contracts import Invocation, Label, Record

type Status = Literal["pending", "approved", "declined", "cancelled", "consumed"]
_COLUMNS = "id,actor,reviewer,invocation,created,expires,status"


class Approval(Record):
    id: Label
    actor: Label
    reviewer: Label
    call: Invocation
    created: float
    expires: float
    status: Status = "pending"


class ApprovalUnavailable(ValueError):
    """The request is absent, expired, already settled or belongs to a different principal."""


def _read(row) -> Approval:
    if not row:
        # Deliberately identical for unknown and unauthorized keys.
        raise ApprovalUnavailable("approval unavailable")
    key, actor, reviewer, raw, start, end, status = row
    return Approval(
        id=key,
        actor=actor,
        reviewer=reviewer,
        call=Invocation.model_validate_json(raw),
        created=start,
        expires=end,
        status=status,
    )


class Approvals:
    """An approved action remains revocable until the resource owner consumes it."""

    def __init__(self, db: sqlite3.Connection, *, clock: Callable[[], float] = time.time):
        self.db = db
        self.clock = clock
        db.execute("""CREATE TABLE IF NOT EXISTS agent_approvals(
            id TEXT PRIMARY KEY, actor TEXT NOT NULL, reviewer TEXT NOT NULL,
            invocation TEXT NOT NULL, created REAL NOT NULL, expires REAL NOT NULL,
            status TEXT NOT NULL CHECK (status IN ('pending','approved','declined','cancelled','consumed')),
            CHECK (created < expires))""")
        db.execute(
            "CREATE INDEX IF NOT EXISTS approval_sender ON agent_approvals(actor,status,created)"
        )
        db.execute(
            "CREATE INDEX IF NOT EXISTS approval_recipient ON agent_approvals(reviewer,status,created)"
        )
        db.execute("CREATE INDEX IF NOT EXISTS approval_expiry ON agent_approvals(expires)")

    def propose(self, actor: str, reviewer: str, call: Invocation, *, lifetime: float) -> Approval:
        start = self.clock()
        if not math.isfinite(lifetime) or lifetime <= 0 or start + lifetime <= start:
            raise ValueError("invalid approval lifetime")
        item = Approval(
            id=uuid4().hex,
            actor=actor,
            reviewer=reviewer,
            call=call,
            created=start,
            expires=start + lifetime,
        )
        # Persist the whole typed command. Later requests contain only an opaque key.
        raw = item.call.model_dump_json()
        if len(raw.encode()) > 1 << 20:
            raise ValueError("approval too large")
        self.db.execute(
            f"INSERT INTO agent_approvals({_COLUMNS}) VALUES(?,?,?,?,?,?,?)",
            (item.id, actor, reviewer, raw, start, item.expires, item.status),
        )
        return item.model_copy(deep=True)

    def active(
        self, *, reviewer: str | None = None, actor: str | None = None, limit: int = 64
    ) -> list[Approval]:
        if not (actor or reviewer) or type(limit) is not int or not 1 <= limit <= 256:
            raise ValueError("choose a principal and bounded window")
        at = self.clock()
        clauses = ["status IN ('pending','approved')", "created<=?", "expires>?"]
        args = [at, at]
        for column, principal in (("actor", actor), ("reviewer", reviewer)):
            if principal is not None:
                clauses.append(f"{column}=?")
                args.append(principal)
        rows = self.db.execute(
            f"SELECT {_COLUMNS} FROM agent_approvals WHERE {' AND '.join(clauses)} ORDER BY created,id LIMIT ?",
            (*args, limit),
        )
        return [_read(row) for row in rows]

    def decide(self, key: str, *, actor: str, reviewer: str, accept: bool) -> Approval:
        if type(accept) is not bool:
            raise ValueError("expected an explicit decision")
        at = self.clock()
        status = "approved" if accept else "declined"
        row = self.db.execute(
            f"""UPDATE agent_approvals SET status=? WHERE id=? AND actor=? AND reviewer=?
                AND status='pending' AND created<=? AND expires>? RETURNING {_COLUMNS}""",
            (status, key, actor, reviewer, at, at),
        ).fetchone()
        return _read(row)

    def cancel(self, key: str, *, actor: str, reviewer: str):
        changed = self.db.execute(
            """UPDATE agent_approvals SET status='cancelled'
               WHERE id=? AND actor=? AND reviewer=? AND status IN ('pending','approved')""",
            (key, actor, reviewer),
        )
        if not changed.rowcount:
            raise ApprovalUnavailable("approval unavailable")

    def execute[T](self, key: str, *, actor: str, apply: Callable[[Approval], T]) -> T:
        """Consume and perform a synchronous, local effect as one atomic operation.

        To contact another service, the effect should enqueue a durable command.
        Never wait on the network inside this transaction.
        """
        if inspect.iscoroutinefunction(apply):
            raise TypeError("an approval effect must be synchronous")
        if not self.db.in_transaction:
            self.db.execute("BEGIN IMMEDIATE")
        self.db.execute("SAVEPOINT approval_effect")
        try:
            at = self.clock()
            row = self.db.execute(
                f"""UPDATE agent_approvals SET status='consumed'
                    WHERE id=? AND actor=? AND status='approved' AND created<=? AND expires>?
                    RETURNING {_COLUMNS}""",
                (key, actor, at, at),
            ).fetchone()
            result = apply(_read(row))
            if inspect.isawaitable(result):
                if inspect.iscoroutine(result):
                    result.close()
                raise TypeError("an approval effect must be synchronous")
            return result
        except BaseException:
            self.db.execute("ROLLBACK TO approval_effect")
            raise
        finally:
            self.db.execute("RELEASE approval_effect")

    def prune(self) -> int:
        """Remove records past their original expiry, including settled decisions."""
        return self.db.execute(
            "DELETE FROM agent_approvals WHERE expires<=?", (self.clock(),)
        ).rowcount
