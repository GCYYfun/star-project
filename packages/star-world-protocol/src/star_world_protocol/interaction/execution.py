"""Action execution and replay. A durable tool commits its effects and receipt together."""

import inspect
import math
import sqlite3
from types import MappingProxyType

from .capabilities import Catalog, check, check_outcome
from .codec import Invalid, Packet, dumps, loads, message, require, uid
from .history import Record, Replay


class RejectAction(Exception):
    """The provider declined an action before accepting it."""


class CancelAction(Exception):
    """The provider confirms it stopped the operation."""


class Action:
    def __init__(self, p: Packet, tool, record, replay: Replay, publish, validate=None):
        self.sender = p.sender
        self.recipient = p.recipient
        self.id = p.content["action_id"]
        self.intent = p.content.get("intent")
        self.name = p.content["name"]
        self.revision = p.content["revision"]
        self._record = record
        self._replay = replay
        self._tool = tool
        self._publish = publish
        self._validate = validate
        self._closed = False

    def result(self, status, data):
        require(not self._closed, "already_finished")
        item = {
            "outcome_id": uid(),
            "refs": [self.id],
            "status": status,
            "sequence": len(self._record.history),
            "data": data,
        }
        message("outcome", item)
        check_outcome(item, self._tool.spec)
        require(len(dumps(item).encode()) < 1_044_000, "resource_limit")
        if self._validate:
            self._validate(item)
        return item

    async def _update(self, status, data):
        require(
            not self._tool.atomic
            and len(self._record.history) < 31
            and self._record.size < 2 * 1024 * 1024,
            "resource_limit",
        )
        item = self.result(status, data)
        self._replay.append(self._record, item)
        await self._publish(item)

    async def accepted(self, text):
        await self._update("accepted", {"text": text})

    async def running(self, data):
        await self._update("running", data)


class Executor:
    """In-memory history for streaming handlers. Optional SQLite for sync atomic handlers."""

    def __init__(
        self,
        catalog: Catalog,
        db: sqlite3.Connection | None = None,
        *,
        retention=60,
        max_records=512,
        max_bytes=16 * 1024 * 1024,
    ):
        require(
            math.isfinite(retention)
            and retention >= 0
            and type(max_records) is int
            and max_records > 0
            and type(max_bytes) is int
            and max_bytes > 0,
            "invalid_limits",
        )
        self.catalog = catalog
        self.db = db
        self._replay = Replay(retention, max_records, max_bytes)
        self.records = MappingProxyType(self._replay.records)
        if db is not None:
            db.execute("""CREATE TABLE IF NOT EXISTS swp_receipts (
                destination TEXT, source TEXT, action TEXT, body TEXT NOT NULL,
                terminal TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(destination,source,action))""")
            db.execute("CREATE INDEX IF NOT EXISTS receipt_time ON swp_receipts(at)")
        if db is None:
            require(
                not any(getattr(t, "atomic", False) for t in catalog.bindings.values()),
                "missing_ledger",
            )

    def _receipt(self, key, body):
        if self.db is None:
            return None
        row = self.db.execute(
            "SELECT body,terminal FROM swp_receipts WHERE destination=? AND source=? AND action=?",
            key,
        ).fetchone()
        if row:
            require(row[0] == body, "action_conflict")
            return loads(row[1])

    def _atomic(self, key, body, tool, ctx, params):
        db = self.db
        require(not db.in_transaction, "busy_transaction")
        with db:
            db.execute("BEGIN IMMEDIATE")
            if prior := self._receipt(key, body):
                return prior
            db.execute("SAVEPOINT action_effect")
            try:
                if inspect.iscoroutinefunction(tool.handle):
                    raise TypeError("async handler cannot be atomic")
                output = tool.handle(ctx, params)
                if inspect.isawaitable(output):
                    if inspect.iscoroutine(output):
                        output.close()
                    raise TypeError("atomic handlers must be synchronous")
                result = ctx.result("completed", output)
            except Exception as err:
                db.execute("ROLLBACK TO action_effect")
                result = self._failure(ctx, err)
            db.execute("RELEASE action_effect")
            db.execute(
                "INSERT INTO swp_receipts VALUES(?,?,?,?,?,unixepoch())",
                (*key, body, dumps(result)),
            )
            db.execute("DELETE FROM swp_receipts WHERE at < unixepoch()-604800")
        return result

    @staticmethod
    def _failure(ctx, exc):
        if isinstance(exc, (RejectAction, CancelAction)):
            status = (
                "cancelled"
                if isinstance(exc, CancelAction)
                else "rejected"
                if not ctx._record.history
                else "failed"
            )
            text = (str(exc) or status)[:1024].encode(errors="replace").decode()
            return ctx.result(status, {"text": text})
        return ctx.result("failed", {"text": "Tool execution failed."})

    async def run(self, p: Packet, publish, *, validate=None):
        c = p.content
        key = (p.recipient, p.sender, c["action_id"])
        body = dumps(c, canonical=True)
        if record := self._replay.find(key, body):
            for item in tuple(record.history):
                await publish(item)
            return
        # Check receipts before resolving the tool. A new deployment may have
        # changed the catalog since this action was first submitted.
        if prior := self._receipt(key, body):
            await publish(prior)
            return

        record = Record(key, body)
        try:
            tool = self.catalog.binding("tool", c["name"], c["revision"])
            check(c["params"], tool.spec["input_schema"])
        except Invalid as error:
            item = {
                "outcome_id": uid(),
                "refs": [c["action_id"]],
                "status": "rejected",
                "sequence": 0,
                "data": {"text": str(error)},
            }
            self._replay.begin(record)
            try:
                self._replay.append(record, item, final=True)
            except Exception:
                self._replay.release(record)
                raise
        else:
            ctx = Action(p, tool, record, self._replay, publish, validate)
            if tool.atomic:
                # No suspension before commit. The ledger alone handles
                # deduplication, even if all streaming slots are occupied.
                try:
                    item = self._atomic(key, body, tool, ctx, c["params"])
                finally:
                    ctx._closed = True
            else:
                item = await self._stream(ctx, record, c["params"])
        # Publication is deliberately outside the execution failure boundary.
        # A lost connection cannot turn a committed success into a rejection.
        await publish(item)

    async def _stream(self, ctx: Action, record: Record, params: dict) -> dict:
        self._replay.begin(record)
        try:
            try:
                output = ctx._tool.handle(ctx, params)
                if inspect.isawaitable(output):
                    output = await output
                item = ctx.result("completed", output)
                self._replay.append(record, item, final=True)
            except Exception as error:
                item = self._failure(ctx, error)
                self._replay.append(record, item, final=True)
            return item
        finally:
            ctx._closed = True
            if not record.finished:
                self._replay.release(record)
