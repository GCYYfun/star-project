"""The message log is append-only. Only participant-scoped receipts leave this store."""

import sqlite3
from collections.abc import Callable
from secrets import token_hex

from star_world_protocol import Receipt, RejectAction

from . import api
from .relations import Relations, User, View
from .storage import query

REPLY_WINDOW_MS = 7 * 86400_000


def _saved(row: sqlite3.Row) -> api.Saved:
    return api.Saved(
        message_id=row["id"], position=row["position"], committed_at=row["committed_at"]
    )


class Timeline:
    def __init__(self, relations: Relations, clock: Callable[[], int]):
        self.relations = relations
        self.db = relations.db
        self.clock = clock

    def _submission(self, who: User, key: str) -> sqlite3.Row | None:
        return query(
            self.db, "SELECT * FROM dm_messages WHERE author=? AND send_id=?", (who.key, key)
        ).fetchone()

    def _check_reply(self, who: User, view: View, req: api.Append) -> None:
        if not req.reply_to:
            if who.agent and not view.other["proactive"]:
                raise RejectAction("reply_required")
            return
        row = self.db.execute(
            "SELECT committed_at FROM dm_messages WHERE thread=? AND id=? AND author=? AND position>=?",
            (view.id, req.reply_to, view.other["owner"], view.me["floor"]),
        ).fetchone()
        if not row:
            raise RejectAction("invalid_reply")
        if who.agent:
            if self.clock() >= row[0] + REPLY_WINDOW_MS:
                raise RejectAction("reply_expired")
            if self.db.execute(
                "SELECT 1 FROM dm_messages WHERE thread=? AND author=? AND reply_to=?",
                (view.id, who.key, req.reply_to),
            ).fetchone():
                raise RejectAction("already_replied")

    def append(self, who: User, req: api.Append) -> api.Saved:
        view = self.relations.require(who, req.thread_id, req.revision, writing=True)
        if not req.text.strip() or any(not (c.isprintable() or c in "\n\t") for c in req.text):
            raise RejectAction("invalid_text")
        previous = self._submission(who, req.send_id)
        if previous:
            if (
                previous["thread"] != view.id
                or previous["position"] < view.me["floor"]
                or previous["text"] != req.text
                or previous["reply_to"] != req.reply_to
            ):
                raise RejectAction("send_conflict")
            return _saved(previous)
        self._check_reply(who, view, req)
        position = self.db.execute(
            "UPDATE dm_threads SET latest=latest+1 WHERE id=? RETURNING latest", (view.id,)
        ).fetchone()[0]
        message = "msg-" + token_hex(16)
        now = self.clock()
        self.db.execute(
            "INSERT INTO dm_messages VALUES(?,?,?,?,?,?,?,?)",
            (message, view.id, position, who.key, req.send_id, req.text, req.reply_to, now),
        )
        self.relations.signal(view.id, position=position)
        return api.Saved(message_id=message, position=position, committed_at=now)

    def lookup(self, who: User, req: api.Lookup) -> api.Result:
        view = self.relations.require(who, req.thread_id, reading=True)
        row = self._submission(who, req.send_id)
        if not row or row["thread"] != view.id or row["position"] < view.me["floor"]:
            return api.Result(receipt=None)
        return api.Result(receipt=_saved(row))

    def history(self, who: User, req: api.History) -> api.Page:
        view = self.relations.require(who, req.thread_id, req.revision, reading=True)
        before = req.before if req.before is not None else view.thread["latest"] + 1
        rows = query(
            self.db,
            "SELECT * FROM dm_messages WHERE thread=? AND position>=? AND position<? "
            "ORDER BY position DESC LIMIT ?",
            (view.id, view.me["floor"], before, req.limit + 1),
        ).fetchall()
        items = [
            api.Message(
                **_saved(row).model_dump(),
                thread_id=view.id,
                author_id="self" if row["author"] == who.key else "other",
                text=row["text"],
                reply_to=row["reply_to"],
            )
            for row in reversed(rows[: req.limit])
        ]
        return api.Page(items=items, before=items[0].position if len(rows) > req.limit else None)

    def read(self, who: User, req: api.Read) -> Receipt:
        view = self.relations.require(who, req.thread_id, req.revision, reading=True)
        if not view.me["floor"] <= req.position <= view.thread["latest"]:
            raise RejectAction("invalid_position")
        changed = self.db.execute(
            "UPDATE dm_members SET seen=? WHERE thread=? AND owner=? AND seen<?",
            (req.position, view.id, who.key, req.position),
        ).rowcount
        if changed:
            self.relations.notify(who.key)
        return Receipt(text="read")
