"""One operator approval, one controller grant, at most one live binding per AC."""

import json
import secrets
import sqlite3
import time
from collections.abc import Mapping
from dataclasses import dataclass
from hashlib import sha256

from star_world_protocol import RejectAction

from ..sessions import AdmissionError, Session, SessionHub, Ticket
from .contracts import Grant, Register, Revoke


class Denied(RejectAction):
    """Stable error codes suitable for either an HTTP or an SWP caller."""


@dataclass(frozen=True, slots=True)
class Principal:
    subject_id: str
    name: str
    epoch: int
    scopes: frozenset[str]
    expires_at: int
    modules: frozenset[str] = frozenset({"scene"})


class Authority:
    """All methods run on one event loop. No await inside a database transaction."""

    def __init__(
        self,
        db: sqlite3.Connection,
        hubs: Mapping[str, SessionHub],
        ttl: int,
        *,
        routes: Mapping[str, str] | None = None,
    ):
        self.db = db
        self.hubs = hubs
        self.ttl = ttl
        self.routes = dict(routes) if routes is not None else {"scene": "world"}

    def _policy(self, subject: str, generation: int) -> tuple[list[str], list[str]]:
        # Original stores and credentials issued by a pre-Profile binary grant only scene.
        row = self.db.execute(
            "SELECT allowed, generation, granted FROM character_modules WHERE subject_id=?",
            (subject,),
        ).fetchone()
        if row is None:
            return ["scene"], ["scene"]
        allowed = json.loads(row[0])
        granted = (
            json.loads(row[2]) if row[1] == generation else ["scene"] if "scene" in allowed else []
        )
        return allowed, granted

    def _character(self, subject: str):
        row = self.db.execute("SELECT * FROM characters WHERE subject_id=?", (subject,)).fetchone()
        if row is None:
            raise Denied("unknown_character")
        return row

    def _binding(self, subject: str):
        return self.db.execute("SELECT * FROM bindings WHERE subject_id=?", (subject,)).fetchone()

    def _session(self, row) -> Session | None:
        if time.monotonic() >= row["deadline"]:
            return None
        try:
            return self.hubs[row["binding"]].get(row["peer_id"])
        except AdmissionError:
            return None

    def describe(self, subject: str) -> dict:
        character = self._character(subject)
        allowed, granted = self._policy(subject, character["generation"])
        row = self._binding(subject)
        state = "offline" if character["scopes"] else "revoked"
        if character["generation"] == 0:
            state = "registered"
        if row and not row["released"] and (session := self._session(row)):
            if session.state == "pending":
                state = "pending"
            elif session.state == "connected":
                state = "active" if row["epoch"] is not None else "connected"
        return {
            **{k: character[k] for k in ("subject_id", "name", "owner_id", "generation", "epoch")},
            "allowed": json.loads(character["allowed"]),
            "scopes": json.loads(character["scopes"]) if character["scopes"] else [],
            "allowed_modules": allowed,
            "modules": granted if character["scopes"] else [],
            "state": state,
        }

    def register(self, request: Register) -> dict:
        subject = "ac-" + secrets.token_hex(16)
        with self.db:
            self.db.execute(
                "INSERT INTO characters(subject_id, owner_id, name, allowed) VALUES (?,?,?,?)",
                (subject, request.owner_id, request.name, json.dumps(request.scopes)),
            )
            self.db.execute(
                "INSERT INTO character_modules VALUES (?,?,0,'[]')",
                (subject, json.dumps(request.modules)),
            )
        return self.describe(subject)

    async def authorize(self, subject: str, request: Grant | Revoke) -> dict:
        """Fence pending and active peers before yielding to transport shutdown."""
        secret = None
        scopes = None
        with self.db:
            self.db.execute("BEGIN IMMEDIATE")
            character = self._character(subject)
            if character["generation"] != request.generation:
                raise Denied("stale_generation")
            allowed, _ = self._policy(subject, request.generation)
            if isinstance(request, Grant):
                if request.owner_id != character["owner_id"]:
                    raise Denied("wrong_owner")
                if not set(request.scopes) <= set(json.loads(character["allowed"])) or not set(
                    request.modules
                ) <= set(allowed):
                    raise Denied("scope_forbidden")
                secret = secrets.token_urlsafe(32)
                scopes = json.dumps(request.scopes)
            self.db.execute(
                "UPDATE characters SET generation=generation+1,controller_digest=?,scopes=? "
                "WHERE subject_id=?",
                (sha256(secret.encode()).digest() if secret else None, scopes, subject),
            )
            self.db.execute(
                "INSERT INTO character_modules VALUES (?,?,?,?) ON CONFLICT(subject_id) "
                "DO UPDATE SET generation=excluded.generation,granted=excluded.granted",
                (
                    subject,
                    json.dumps(allowed),
                    request.generation + 1,
                    json.dumps(request.modules if isinstance(request, Grant) else []),
                ),
            )
            previous = self._binding(subject)
            self.db.execute("DELETE FROM bindings WHERE subject_id=?", (subject,))
            result = self.describe(subject)
        if previous:
            await self.hubs[previous["binding"]].revoke(previous["peer_id"])
        if secret:
            result["controller_token"] = secret
        return result

    async def admit(self, token: str, binding: str) -> Ticket:
        """Only the controller can reserve a new peer. Never reuse a transport identity."""
        digest = sha256(token.encode()).digest()
        if binding not in self.hubs:
            raise Denied("binding_unavailable")
        while True:
            row = self.db.execute(
                "SELECT subject_id,generation FROM characters WHERE controller_digest=?", (digest,)
            ).fetchone()
            if row is None:
                raise Denied("invalid_controller")
            previous = self._binding(row["subject_id"])
            if previous is None:
                break
            session = self._session(previous)
            if not previous["released"] and session and session.state != "disconnected":
                raise Denied("controller_busy")
            # Retire the old peer, then recheck the credential and slot after the await.
            await self._retire(previous)

        hub = self.hubs[binding]
        deadline = time.monotonic() + self.ttl
        _, granted = self._policy(row["subject_id"], row["generation"])
        services = {self.routes[item] for item in granted if item in self.routes}
        if not services:
            raise Denied("missing_module")
        ticket = hub.issue({"directory", *services}, ttl=self.ttl)
        try:
            with self.db:
                self.db.execute(
                    "INSERT INTO bindings(subject_id,binding,peer_id,generation,deadline,expires_at) "
                    "VALUES (?,?,?,?,?,?)",
                    (
                        row["subject_id"],
                        binding,
                        ticket.session.peer_id,
                        row["generation"],
                        deadline,
                        ticket.session.expires_at,
                    ),
                )
        except Exception:
            await hub.revoke(ticket.session.peer_id)
            raise
        return ticket

    async def _retire(self, row):
        with self.db:
            self.db.execute("DELETE FROM bindings WHERE peer_id=?", (row["peer_id"],))
        await self.hubs[row["binding"]].revoke(row["peer_id"])

    async def collect(self):
        for row in self.db.execute("SELECT * FROM bindings").fetchall():
            session = self._session(row)
            if session is None or session.state == "disconnected":
                await self._retire(row)

    def _controller(self, binding: str, peer: str):
        row = self.db.execute(
            "SELECT b.*, c.name, c.scopes FROM bindings b JOIN characters c USING(subject_id) "
            "WHERE b.binding=? AND b.peer_id=? AND b.generation=c.generation "
            "AND (b.epoch IS NULL OR b.epoch=c.epoch) AND NOT b.released",
            (binding, peer),
        ).fetchone()
        session = row and self._session(row)
        if not session or session.state != "connected":
            raise Denied("inactive_controller")
        return row, min(session.expires_at, row["expires_at"])

    def check_connection(self, binding: str, peer: str):
        self._controller(binding, peer)

    def offered(self, binding: str, peer: str) -> set[str]:
        row, _ = self._controller(binding, peer)
        _, granted = self._policy(row["subject_id"], row["generation"])
        return self.routes.keys() & set(granted)

    def activate(self, binding: str, peer: str, modules: set[str] | None = None) -> Principal:
        """Called by the SWP atomic executor. Receipt and control epoch commit together."""
        row, _ = self._controller(binding, peer)
        if modules is None:
            modules = {"scene"}
        if row["epoch"] is not None:
            raise Denied("already_attached")
        if not modules or not modules <= self.offered(binding, peer):
            raise Denied("missing_module")
        epoch = self.db.execute(
            "UPDATE characters SET epoch=epoch+1 WHERE subject_id=? RETURNING epoch",
            (row["subject_id"],),
        ).fetchone()[0]
        self.db.execute(
            "UPDATE bindings SET epoch=?,enabled=? WHERE peer_id=?",
            (epoch, json.dumps(sorted(modules)), peer),
        )
        return self.resolve(binding, peer, None)

    def resolve(self, binding: str, peer: str, scope: str | None = "scene") -> Principal:
        row, expires = self._controller(binding, peer)
        if row["epoch"] is None:
            raise Denied("not_attached")
        modules = frozenset(json.loads(row["enabled"]))
        scopes = frozenset(json.loads(row["scopes"])) if "scene" in modules else frozenset()
        if scope is not None and scope not in (scopes | modules):
            raise Denied("scope_forbidden")
        return Principal(row["subject_id"], row["name"], row["epoch"], scopes, expires, modules)

    def online(self, subject: str, module: str) -> bool:
        row = self._binding(subject)
        if row is None:
            return False
        try:
            self.resolve(row["binding"], row["peer_id"], module)
        except Denied:
            return False
        return True

    def renew(self, binding: str, peer: str, epoch: int) -> int:
        if self.resolve(binding, peer, None).epoch != epoch:
            raise Denied("stale_epoch")
        # Network renewal alone cannot extend authority if the action rolls back.
        deadline = time.monotonic() + self.ttl
        try:
            expires = self.hubs[binding].renew(peer, ttl=self.ttl).expires_at
        except AdmissionError:
            raise Denied("inactive_controller") from None
        self.db.execute(
            "UPDATE bindings SET deadline=?,expires_at=? WHERE peer_id=?",
            (deadline, expires, peer),
        )
        return expires

    def release(self, binding: str, peer: str, epoch: int):
        if self.resolve(binding, peer, None).epoch != epoch:
            raise Denied("stale_epoch")
        self.db.execute("UPDATE bindings SET released=1 WHERE peer_id=?", (peer,))
