"""World owns live speech. A private encounter ends with either participant's visit."""

import sqlite3
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass
from secrets import token_hex

from star_world_protocol import RejectAction

from ..island import Island
from ..residents import now_ms
from . import api
from .scene import Blocked, Body, Roster, Scene

INVITATION_MS = 60_000
CHANNEL_MS = 600_000
BUBBLE_MS = 10_000
NOTICE_MS = 5000


@dataclass(frozen=True, slots=True)
class Delivery:
    peer: str
    heard: api.Heard
    audience: dict[str, str]


class Room:
    def __init__(
        self, island: Island, roster: Roster, blocked: Blocked, *, clock: Callable[[], int] = now_ms
    ):
        self.scene = Scene(island, roster, blocked, clock)
        self.roster = roster
        self.clock = clock
        self.db = island.db
        self.read = self.scene.read
        self.approach = self.scene.approach
        self.filter = self.scene.filter
        self.position = 0
        # A read can observe separation before maintenance commits the expiry.
        # Latch that observation even when a rejected DM rolls back its transaction.
        self._ended: set[str] = set()
        self._recent: dict[str, deque[int]] = {}
        self.db.execute("""
            CREATE TEMP TABLE conversations (
                id TEXT PRIMARY KEY, mode TEXT NOT NULL, source TEXT NOT NULL, target TEXT,
                actor TEXT NOT NULL, other TEXT, state TEXT NOT NULL, revision INTEGER NOT NULL,
                expires INTEGER NOT NULL, encounter TEXT UNIQUE
            )
        """)

    def _rows(self, condition: str, *values: str) -> list[sqlite3.Row]:
        cursor = self.db.cursor()
        cursor.row_factory = sqlite3.Row
        return cursor.execute("SELECT * FROM conversations WHERE " + condition, values).fetchall()

    def _valid(self, row: sqlite3.Row, bodies: dict[str, Body], now: int) -> bool:
        if row["id"] in self._ended:
            return False
        if row["state"] not in {"open", "pending", "active"}:
            return False
        if self._eligible(row, bodies, now):
            return True
        self._ended.add(row["id"])
        return False

    def _eligible(self, row: sqlite3.Row, bodies: dict[str, Body], now: int) -> bool:
        source = bodies.get(row["source"])
        if (
            now >= row["expires"]
            or source is None
            or "speech" not in source.modules
            or source.actor_id != row["actor"]
        ):
            return False
        if row["mode"] == "nearby":
            return row["state"] == "open"
        target = bodies.get(row["target"])
        return bool(
            target
            and target.actor_id == row["other"]
            and row["state"] in {"pending", "active"}
            and self.scene.pair_allowed(source, target, now)
        )

    @staticmethod
    def _view(row: sqlite3.Row, peer: str) -> api.Conversation:
        incoming = row["target"] == peer
        return api.Conversation(
            conversation_id=row["id"],
            revision=row["revision"],
            mode=row["mode"],
            state=row["state"],
            incoming=incoming,
            expires_at=row["expires"],
            actor_id=row["actor"] if incoming or not row["other"] else row["other"],
            encounter_id=row["encounter"] if row["state"] == "active" else None,
        )

    def _match(self, peer: str, ref: api.Reference) -> sqlite3.Row:
        rows = self._rows("id=? AND (source=? OR target=?)", ref.conversation_id, peer, peer)
        if not rows or not self._valid(rows[0], self.roster(), self.clock()):
            raise RejectAction("inactive_conversation")
        if rows[0]["revision"] != ref.revision:
            raise RejectAction("stale_revision")
        return rows[0]

    def open(self, peer: str, req: api.Open) -> api.Conversation:
        bodies = self.roster()
        me = self.scene.current(bodies, peer)
        now = self.clock()
        if "speech" not in me.modules:
            raise RejectAction("speech_unavailable")
        other = None
        if req.mode == "nearby":
            if req.actor_id is not None:
                raise RejectAction("invalid_target")
            for row in self._rows("source=? AND mode='nearby'", peer):
                if self._valid(row, bodies, now):
                    return self._view(row, peer)
        else:
            other = self.scene.target(bodies, me, req.actor_id)
            if not self.scene.pair_allowed(me, other, now):
                raise RejectAction("invitation_forbidden")
            pending = 0
            for row in self._rows("mode='pair' AND (actor=? OR other=?)", me.actor_id, me.actor_id):
                if not self._valid(row, bodies, now):
                    continue
                if other.actor_id in (row["actor"], row["other"]):
                    if peer not in (row["source"], row["target"]):
                        raise RejectAction("already_in_conversation")
                    return self._view(row, peer)
                if row["state"] == "pending" and row["source"] == peer:
                    pending += 1
            if pending >= 4:
                raise RejectAction("invitation_limit")
        key = "talk-" + token_hex(12)
        self.db.execute(
            "INSERT INTO conversations VALUES (?,?,?,?,?,?,?,1,?,NULL)",
            (
                key,
                req.mode,
                peer,
                other.peer if other else None,
                me.actor_id,
                other.actor_id if other else None,
                "pending" if other else "open",
                now + (INVITATION_MS if other else CHANNEL_MS),
            ),
        )
        return self._view(self._rows("id=?", key)[0], peer)

    def _change(self, peer: str, row: sqlite3.Row, state: str) -> api.Conversation:
        accepted = state == "active"
        self.db.execute(
            "UPDATE conversations SET state=?,revision=revision+1,expires=?,encounter=? WHERE id=?",
            (
                state,
                self.clock() + (CHANNEL_MS if accepted else NOTICE_MS),
                "meet-" + token_hex(16) if accepted else None,
                row["id"],
            ),
        )
        return self._view(self._rows("id=?", row["id"])[0], peer)

    def decide(self, peer: str, req: api.Decide) -> api.Conversation:
        row = self._match(peer, req)
        if row["target"] != peer or row["state"] != "pending":
            raise RejectAction("not_invited")
        return self._change(peer, row, "active" if req.accept else "declined")

    def leave(self, peer: str, req: api.Leave) -> api.Conversation:
        return self._change(peer, self._match(peer, req), "left")

    def end_pair(self, first: str, second: str) -> None:
        """End pending and accepted conversations, including unredeemed proofs."""
        actors = {b.subject: b.actor_id for b in self.roster().values()}
        a, b = actors.get(first), actors.get(second)
        if a and b:
            self.db.execute(
                "UPDATE conversations SET state='left',revision=revision+1,encounter=NULL,expires=? "
                "WHERE mode='pair' AND state IN ('pending','active') AND "
                "((actor=? AND other=?) OR (actor=? AND other=?))",
                (self.clock() + NOTICE_MS, a, b, b, a),
            )

    def state(self, peer: str) -> api.Conversations:
        bodies = self.roster()
        current = self.scene.current(bodies, peer)
        if "speech" not in current.modules:
            raise RejectAction("speech_unavailable")
        now = self.clock()
        return api.Conversations(
            items=[
                self._view(row, peer)
                for row in self._rows("source=? OR target=? ORDER BY rowid DESC", peer, peer)
                if current.actor_id in (row["actor"], row["other"])
                and (
                    self._valid(row, bodies, now)
                    or (row["state"] in {"left", "declined", "expired"} and now < row["expires"])
                )
            ]
        )

    def encounter(self, key: str) -> tuple[str, str] | None:
        rows = self._rows("encounter=? AND state='active'", key)
        if rows and self._valid(rows[0], self.roster(), self.clock()):
            return rows[0]["source"], rows[0]["target"]
        return None

    def say(self, peer: str, req: api.Say) -> Delivery:
        row = self._match(peer, req)
        if row["mode"] != "nearby" or not req.text.strip() or not req.text.isprintable():
            raise RejectAction("speech_forbidden")
        bodies = self.roster()
        source = bodies[peer]
        now = self.clock()
        times = self._recent.setdefault(source.subject, deque())
        while times and times[0] <= now - 5000:
            times.popleft()
        if len(times) >= 6:
            raise RejectAction("speech_limit")
        times.append(now)
        self.position += 1
        heard = api.Heard(
            **req.model_dump(),
            actor_id=source.actor_id,
            position=self.position,
            expires_at=min(now + BUBBLE_MS, row["expires"]),
        )
        audience = {
            p.peer: p.actor_id for p in bodies.values() if self.scene.audible(source, p, now)
        }
        return Delivery(peer, heard, audience)

    def can_hear(self, delivery: Delivery, peer: str) -> bool:
        now = self.clock()
        if now >= delivery.heard.expires_at or peer not in delivery.audience:
            return False
        bodies = self.roster()
        rows = self._rows(
            "id=? AND source=? AND mode='nearby' AND revision=?",
            delivery.heard.conversation_id,
            delivery.peer,
            delivery.heard.revision,
        )
        if not rows or not self._valid(rows[0], bodies, now):
            return False
        source, listener = bodies.get(delivery.peer), bodies.get(peer)
        return bool(
            source
            and listener
            and source.actor_id == delivery.heard.actor_id
            and delivery.audience[peer] == listener.actor_id
            and self.scene.audible(source, listener, now)
        )

    def collect(self) -> None:
        now = self.clock()
        bodies = self.roster()
        self.scene.collect(bodies)
        for row in self._rows("state IN ('pending','active','open')"):
            if not self._valid(row, bodies, now):
                self._change(row["source"], row, "expired")
        self.db.execute("DELETE FROM conversations WHERE expires<=?", (now,))
        self._ended.clear()
        for subject, times in tuple(self._recent.items()):
            if not times or times[-1] <= now - 5000:
                self._recent.pop(subject, None)
