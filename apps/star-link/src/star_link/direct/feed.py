"""A device consumes ordered references, never a cached copy of private messages."""

import hmac
import json
import sqlite3
from collections.abc import Callable

from star_world_protocol import Receipt, RejectAction

from . import api
from .relations import Relations, User, View
from .storage import query


class Feed:
    def __init__(self, relations: Relations, online: Callable[[str], bool]):
        self.relations = relations
        self.online = online
        self.db = relations.db
        self._key = self.db.execute("SELECT cursor_key FROM dm_settings").fetchone()[0]

    def _cursor(self, who: User, purpose: str, start: int, end: int) -> str:
        fields = json.dumps([who.key, who.consumer, purpose, start, end]).encode()
        tag = hmac.digest(self._key, fields, "sha256").hex()
        return f"{start}.{end}.{tag}"

    def _bounds(self, who: User, purpose: str, token: str) -> tuple[int, int]:
        try:
            first, last, _ = token.split(".")
            start, end = int(first), int(last)
            if hmac.compare_digest(self._cursor(who, purpose, start, end), token):
                return start, end
        except ValueError:
            pass
        raise RejectAction("invalid_cursor")

    def _contact(self, who: User, view: View) -> api.Contact:
        actions = view.decisions()
        if view.live:
            if not who.agent or view.other["proactive"]:
                actions.append("send")
            if who.agent:
                actions.append("reply")
            if not who.agent and view.other["agent"] and view.state == "linked":
                actions.append("grant")
        readable = view.readable
        unread = 0
        if readable:
            actions.append("history")
            unread = self.db.execute(
                "SELECT count(*) FROM dm_messages WHERE thread=? AND author=? AND position>?",
                (view.id, view.other["owner"], max(view.me["seen"], view.me["floor"] - 1)),
            ).fetchone()[0]
        return api.Contact(
            **view.access().model_dump(),
            name=view.other["name"],
            agent=bool(view.other["agent"]),
            online=view.live and self.online(view.other["owner"]),
            actions=actions,
            proactive=bool(view.me["proactive"]),
            latest=view.thread["latest"] if readable else 0,
            unread=unread,
        )

    def contacts(self, who: User, req: api.ListContacts) -> api.Contacts:
        after = self._bounds(who, "list", req.cursor)[1] if req.cursor else 0
        items = []
        next_cursor = None
        for rowid, key in self.db.execute(
            "SELECT rowid,thread FROM dm_members WHERE owner=? AND rowid>? ORDER BY rowid",
            (who.key, after),
        ):
            view = self.relations.find(who, key)
            if view:
                if len(items) >= req.limit:
                    next_cursor = self._cursor(who, "list", 0, after)
                    break
                items.append(self._contact(who, view))
            after = rowid
        return api.Contacts(items=items, next_cursor=next_cursor)

    def _progress(self, who: User) -> int:
        row = self.db.execute(
            "SELECT seq FROM dm_progress WHERE owner=? AND consumer=?", (who.key, who.consumer)
        ).fetchone()
        return row[0] if row else 0

    def _visible(self, who: User, rows: list[sqlite3.Row]) -> list[api.Change]:
        changes = []
        for row in rows:
            view = self.relations.find(who, row["thread"])
            if not view or row["seq"] < view.me["since"]:
                continue
            if row["kind"] == "message" and not view.live and who.agent:
                continue
            changes.append(
                api.Change(
                    thread_id=row["thread"],
                    revision=row["revision"],
                    kind=row["kind"],
                    position=row["position"],
                )
            )
        return changes

    def authorize_page(self, who: User, page: api.Changes) -> None:
        # A thread ID survives multiple relationships. Replaying a previous page
        # must respect the current grant's starting point, even after relinking.
        start, end = self._bounds(who, "sync", page.next_cursor)
        rows = query(
            self.db,
            "SELECT * FROM dm_changes WHERE owner=? AND seq>? AND seq<=? ORDER BY seq",
            (who.key, start, end),
        ).fetchall()
        if self._visible(who, rows) != page.changes:
            raise RejectAction("access_denied")

    def sync(self, who: User, req: api.Sync) -> api.Changes:
        start = self._bounds(who, "sync", req.cursor)[1] if req.cursor else self._progress(who)
        rows = query(
            self.db,
            "SELECT * FROM dm_changes WHERE owner=? AND seq>? ORDER BY seq LIMIT ?",
            (who.key, start, req.limit + 1),
        ).fetchall()
        window = rows[: req.limit]
        end = window[-1]["seq"] if window else start
        return api.Changes(
            changes=self._visible(who, window),
            next_cursor=self._cursor(who, "sync", start, end),
            more=len(rows) > req.limit,
        )

    def ack(self, who: User, req: api.Ack) -> Receipt:
        start, end = self._bounds(who, "sync", req.cursor)
        current = self._progress(who)
        if start > current:
            raise RejectAction("cursor_gap")
        if end > current:
            self.db.execute(
                "INSERT INTO dm_progress VALUES(?,?,?) ON CONFLICT(owner,consumer) "
                "DO UPDATE SET seq=excluded.seq",
                (who.key, who.consumer, end),
            )
        return Receipt(text="acknowledged")
