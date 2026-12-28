"""Resolve the two members from trusted sessions and World-issued encounters."""

import sqlite3
from collections.abc import Callable
from dataclasses import dataclass
from secrets import token_hex

from star_world_protocol import RejectAction

from . import api
from .storage import query


@dataclass(frozen=True, slots=True)
class User:
    key: str
    name: str
    agent: bool
    session: str
    consumer: str


type Encounter = Callable[[str], tuple[User, User] | None]


@dataclass(frozen=True, slots=True)
class View:
    thread: sqlite3.Row
    me: sqlite3.Row
    other: sqlite3.Row
    live: bool

    @property
    def id(self) -> str:
        return self.thread["id"]

    @property
    def state(self) -> str:
        return self.thread["state"]

    @property
    def readable(self) -> bool:
        return self.live or (not self.me["agent"] and bool(self.thread["saved"]))

    def access(self) -> api.Access:
        return api.Access(thread_id=self.id, state=self.state, revision=self.thread["revision"])

    def decisions(self) -> list[str]:
        if self.state == "blocked":
            return ["unblock"] if self.me["blocked"] else ["block"]
        if self.state == "linked":
            return ["remove", "block"]
        if self.live:
            if self.state == "temporary":
                return ["request", "block"]
            if self.thread["requester"] == self.me["owner"]:
                return ["cancel", "block"]
            return ["accept", "decline", "block"]
        return ["block"]


class Relations:
    def __init__(
        self,
        db: sqlite3.Connection,
        encounter: Encounter,
        notify: Callable[[str], None],
        on_revoke: Callable[[str, str], None],
    ):
        self.db = db
        self.encounter = encounter
        self.notify = notify
        self.on_revoke = on_revoke

    def blocked(self, a: str, b: str) -> bool:
        return bool(
            self.db.execute(
                "SELECT 1 FROM dm_threads WHERE first=? AND second=? AND state='blocked'",
                tuple(sorted((a, b))),
            ).fetchone()
        )

    def signal(self, thread: str, *, position: int | None = None) -> None:
        row = query(self.db, "SELECT * FROM dm_threads WHERE id=?", (thread,)).fetchone()
        kind = (
            "message"
            if position
            else "revoked"
            if row["state"] in ("removed", "blocked")
            else "contact"
        )
        for owner in (row["first"], row["second"]):
            self.db.execute(
                "INSERT INTO dm_changes(owner,thread,revision,kind,position,seq) "
                "SELECT ?,?,?,?,?,coalesce(max(seq),0)+1 FROM dm_changes WHERE owner=?",
                (owner, thread, row["revision"], kind, position, owner),
            )
            self.notify(owner)

    def _meeting(self, key: str, who: User) -> tuple[User, User] | None:
        pair = self.encounter(key)
        if pair and any((p.key, p.session) == (who.key, who.session) for p in pair):
            return pair
        return None

    def find(self, who: User, key: str) -> View | None:
        row = query(
            self.db, "SELECT * FROM dm_threads WHERE id=? AND ? IN (first,second)", (key, who.key)
        ).fetchone()
        if not row:
            return None
        members = query(
            self.db, "SELECT * FROM dm_members WHERE thread=? ORDER BY owner=?", (key, who.key)
        ).fetchall()
        other, me = members
        live = row["state"] == "linked" or bool(
            row["encounter"] and self._meeting(row["encounter"], who)
        )
        # A paired device can view an existing archive but never inherit an on-site session.
        if not live:
            if row["encounter"] or not (me["blocked"] or (row["saved"] and not who.agent)):
                return None
        return View(row, me, other, live)

    def require(
        self,
        who: User,
        key: str,
        revision: int | None = None,
        *,
        writing: bool = False,
        reading: bool = False,
    ) -> View:
        view = self.find(who, key)
        if not view or (writing and not view.live) or (reading and not view.readable):
            raise RejectAction("access_denied")
        if revision is not None and revision != view.thread["revision"]:
            raise RejectAction("stale_revision")
        return view

    def open(self, who: User, req: api.Open) -> api.Access:
        # Only the two members can distinguish a spent proof for an archived
        # relationship from an unrelated or invalid encounter.
        if self.db.execute(
            "SELECT 1 FROM dm_encounters e JOIN dm_threads t ON t.id=e.thread "
            "WHERE e.encounter=? AND ? IN (t.first,t.second) AND t.saved AND t.state='removed'",
            (req.encounter_id, who.key),
        ).fetchone():
            raise RejectAction("spent_encounter")
        pair = self._meeting(req.encounter_id, who)
        if not pair or pair[0].key == pair[1].key:
            raise RejectAction("invalid_encounter")
        keys = sorted(user.key for user in pair)
        row = query(
            self.db, "SELECT * FROM dm_threads WHERE first=? AND second=?", tuple(keys)
        ).fetchone()
        if row and row["state"] == "blocked":
            raise RejectAction("blocked")
        if row and (row["state"] == "linked" or row["encounter"] == req.encounter_id):
            self.db.execute(
                "INSERT OR IGNORE INTO dm_encounters VALUES(?,?)", (req.encounter_id, row["id"])
            )
            return self.require(who, row["id"], writing=True).access()
        if self.db.execute(
            "SELECT 1 FROM dm_encounters WHERE encounter=?", (req.encounter_id,)
        ).fetchone():
            raise RejectAction("spent_encounter")
        if row:
            if row["encounter"] and self.encounter(row["encounter"]):
                raise RejectAction("already_in_conversation")
            key = row["id"]
            self.db.execute(
                "UPDATE dm_threads SET state='temporary',revision=revision+1,requester=NULL,encounter=? WHERE id=?",
                (req.encounter_id, key),
            )
        else:
            key = "dm-" + token_hex(16)
            self.db.execute(
                "INSERT INTO dm_threads(id,first,second,revision,state,encounter) VALUES(?,?,?,1,'temporary',?)",
                (key, *keys, req.encounter_id),
            )
        self.db.execute("INSERT INTO dm_encounters VALUES(?,?)", (req.encounter_id, key))
        # A new relationship never reauthorizes old messages for an external controller.
        latest = row["latest"] if row else 0
        for p in pair:
            self.db.execute(
                "INSERT INTO dm_members(thread,owner,name,agent,floor,since) "
                "SELECT ?,?,?,?,?,coalesce(max(seq),0)+1 FROM dm_changes WHERE owner=? "
                "ON CONFLICT(thread,owner) DO UPDATE SET name=excluded.name, floor=excluded.floor, "
                "since=excluded.since,proactive=0",
                (key, p.key, p.name, p.agent, latest + 1 if p.agent else 1, p.key),
            )
        self.signal(key)
        return self.require(who, key).access()

    def _close(self, key: str) -> None:
        self.db.execute("UPDATE dm_members SET proactive=0 WHERE thread=?", (key,))
        self.db.execute(
            "UPDATE dm_threads SET revision=revision+1,encounter=NULL,requester=NULL,state=CASE "
            "WHEN EXISTS (SELECT 1 FROM dm_members WHERE thread=? AND blocked=1) THEN 'blocked' "
            "ELSE 'removed' END WHERE id=?",
            (key, key),
        )
        self.signal(key)

    def collect(self) -> None:
        rows = self.db.execute(
            "SELECT id,encounter FROM dm_threads WHERE encounter IS NOT NULL"
        ).fetchall()
        for key, encounter in rows:
            if not self.encounter(encounter):
                self._close(key)

    def decide(self, who: User, req: api.Decide) -> api.Access:
        view = self.require(who, req.thread_id, req.revision)
        decision = req.decision
        if decision not in view.decisions():
            raise RejectAction("decision_forbidden")
        if decision in {"block", "unblock", "remove"}:
            if decision != "unblock":
                self.on_revoke(who.key, view.other["owner"])
            if decision != "remove":
                self.db.execute(
                    "UPDATE dm_members SET blocked=? WHERE thread=? AND owner=?",
                    (decision == "block", view.id, who.key),
                )
            self._close(view.id)
        else:
            state = {"request": "pending", "accept": "linked"}.get(decision, "temporary")
            self.db.execute(
                "UPDATE dm_threads SET revision=revision+1,state=?,requester=?,"
                "encounter=CASE WHEN ? THEN NULL ELSE encounter END,saved=max(saved,?) WHERE id=?",
                (
                    state,
                    who.key if state == "pending" else None,
                    state == "linked",
                    state == "linked",
                    view.id,
                ),
            )
            self.signal(view.id)
        status, revision = self.db.execute(
            "SELECT state,revision FROM dm_threads WHERE id=?", (view.id,)
        ).fetchone()
        return api.Access(thread_id=view.id, state=status, revision=revision)

    def grant(self, who: User, req: api.Grant) -> api.Access:
        view = self.require(who, req.thread_id, req.revision)
        if who.agent or not view.other["agent"] or view.state != "linked":
            raise RejectAction("grant_forbidden")
        self.db.execute(
            "UPDATE dm_members SET proactive=? WHERE thread=? AND owner=?",
            (req.enabled, view.id, who.key),
        )
        self.db.execute("UPDATE dm_threads SET revision=revision+1 WHERE id=?", (view.id,))
        self.signal(view.id)
        return self.require(who, view.id).access()
