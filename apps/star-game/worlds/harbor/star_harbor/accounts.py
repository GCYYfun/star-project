"""Local device sessions. No human identifier supplied by the client is trusted."""

import asyncio
import secrets
import sqlite3
import time
from collections import deque
from hashlib import sha256

from aiohttp import web
from star_game import encounters
from star_world_protocol import Access

from .access import INBOX, Member


def digest(value: str) -> str:
    return sha256(value.encode()).hexdigest()


class Accounts:
    def __init__(
        self,
        db: sqlite3.Connection,
        port: int,
        *,
        ac: bool = False,
        residents: bool = True,
        link_only: bool = False,
    ):
        self.db = db
        self.ac = ac
        self.residents = residents
        self.link_only = link_only
        self.cookie = f"star_device_{port}"
        self.tickets: dict[str, tuple[float, Access]] = {}
        self.consumers: dict[str, str] = {}
        self.scene_clients: set[str] = set()
        self.online: set[str] = set()
        self.failures: deque[float] = deque()
        self.world_changed = asyncio.Event()
        self.activity_changed = asyncio.Event()
        self.members: dict[str, Member] = {}
        self.refresh = asyncio.Event()
        self.changed: set[str] = set()
        self.subscriptions = {}

        self.origins = frozenset(
            f"http://{host}:{p}" for host in ("localhost", "127.0.0.1") for p in (port, 5173, 5174)
        )
        db.executescript("""
            CREATE TABLE IF NOT EXISTS devices (hash TEXT PRIMARY KEY,owner TEXT);
            CREATE TABLE IF NOT EXISTS pairing (hash TEXT PRIMARY KEY,owner TEXT,expires REAL);
        """)

    def owner(self, request: web.Request) -> str | None:
        key = digest(request.cookies.get(self.cookie, ""))
        row = self.db.execute("SELECT owner FROM devices WHERE hash=?", (key,)).fetchone()
        return row[0] if row else None

    def require(self, request):
        if not (uid := self.owner(request)):
            raise web.HTTPUnauthorized()
        return uid

    def response(self, data, *, bind: str | None = None, secret: str | None = None):
        reply = web.json_response(data, headers={"Cache-Control": "no-store"})
        if bind:
            secret = secret or secrets.token_urlsafe(32)
            with self.db:
                self.db.execute("INSERT INTO devices VALUES(?,?)", (digest(secret), bind))
            reply.set_cookie(
                self.cookie, secret, httponly=True, samesite="Strict", max_age=365 * 86400
            )
        return reply

    async def body(self, request):
        if request.headers.get("Origin") not in (None, *self.origins):
            raise web.HTTPForbidden()
        if request.content_type != "application/json":
            raise web.HTTPUnsupportedMediaType()
        try:
            data = await request.json()
        except ValueError:
            raise web.HTTPBadRequest() from None
        if not isinstance(data, dict):
            raise web.HTTPBadRequest()
        return data

    async def issue(self, request: web.Request):
        data = await self.body(request)
        channel = data.get("channel")
        if channel not in ("link", "game"):
            raise web.HTTPBadRequest()
        if channel == "game" and self.link_only:
            raise web.HTTPForbidden()
        uid = self.owner(request)
        new = None
        if not uid:
            new = uid = secrets.token_hex(12)
        ticket = secrets.token_urlsafe(32)
        identity = f"{channel}.{uid}.{secrets.token_hex(10)}"
        targets = {INBOX}
        if channel == "game":
            targets.add("world")
        if self.residents:
            targets.update({"keeper", "ferryman"})
            if channel == "link":
                targets.add("assistant")
        now = time.monotonic()
        self.tickets = {k: v for k, v in self.tickets.items() if v[0] > now}
        self.tickets[ticket] = (now + 30, Access(identity, frozenset(targets)))
        stream = "island" if channel == "game" and data.get("scene") is True else channel
        events = self.subscriptions[stream]
        if data.get("activity") is True:
            events = events + self.subscriptions["activity"]
        extra = {}
        secret = None
        if self.ac:
            # A new admission changes SWP identity, never the device's sync position.
            secret = secrets.token_urlsafe(32) if new else request.cookies[self.cookie]
            live = self.online | {access.identity for _, access in self.tickets.values()}
            self.consumers = {k: v for k, v in self.consumers.items() if k in live}
            self.scene_clients.intersection_update(live)
            self.consumers[identity] = digest(secret)
            extra["ac"] = {"profile": "1", "world": not self.link_only, "residents": self.residents}
            if stream == "island":
                self.scene_clients.add(identity)
                events = [*events, encounters.api.HEARD.spec("accepts")]
                extra["emits"] = [encounters.api.SAY.spec("emits")]
        return self.response(
            {
                "ticket": ticket,
                "identity": identity,
                "accepts": events,
                **extra,
            },
            bind=new,
            secret=secret,
        )

    def authenticate(self, ticket: str):
        item = self.tickets.pop(ticket, None)
        return item[1] if item and item[0] > time.monotonic() else None

    def presence(self, peer: str, online: bool):
        temporary = peer.startswith(("game.", "link."))
        if temporary and online:
            channel, owner, _ = peer.split(".")
            self.members[peer] = Member(owner, channel)
        member = self.members.get(peer)
        if not member:
            return
        if online:
            self.online.add(peer)
        else:
            self.online.discard(peer)
            self.consumers.pop(peer, None)
            self.scene_clients.discard(peer)
            if temporary:
                self.members.pop(peer, None)
        if member.channel == "game":
            self.world_changed.set()

    def viewers(self, channel=None):
        return {
            key: self.members[key]
            for key in self.online
            if not channel or self.members[key].channel == channel
        }

    def notify(self, owner: str):
        if any(m.owner == owner for m in self.viewers().values()):
            self.changed.add(owner)
            self.refresh.set()

    async def code(self, request):
        await self.body(request)
        owner = self.require(request)
        code = f"{secrets.randbelow(100_000_000):08d}"
        with self.db:
            self.db.execute("DELETE FROM pairing WHERE expires<? OR owner=?", (time.time(), owner))
            self.db.execute(
                "INSERT INTO pairing VALUES(?,?,?)", (digest(code), owner, time.time() + 120)
            )
        return self.response({"code": code})

    async def pair(self, request):
        code = (await self.body(request)).get("code")
        now = time.time()
        while self.failures and now - self.failures[0] > 60:
            self.failures.popleft()
        if len(self.failures) >= 10:
            raise web.HTTPTooManyRequests()
        if not isinstance(code, str) or len(code) != 8:
            raise web.HTTPBadRequest()
        with self.db:
            row = self.db.execute(
                "DELETE FROM pairing WHERE hash=? AND expires>? RETURNING owner",
                (digest(code), now),
            ).fetchone()
        if not row:
            self.failures.append(now)
            raise web.HTTPForbidden()
        return self.response({"ok": True}, bind=row[0])
