"""Bounded, single-use admissions for one SWP listener. All mutations run on its event loop."""

import asyncio
import secrets
import time
from collections.abc import Iterable
from contextlib import suppress
from dataclasses import dataclass, field
from hashlib import sha256
from typing import Literal, Self

from star_world_protocol import Access, Credential, Router


class AdmissionError(ValueError):
    """A stable public error code without any credential or request content."""


@dataclass(frozen=True, slots=True)
class Session:
    peer_id: str
    targets: tuple[str, ...]
    expires_at: int
    state: Literal["pending", "connected", "disconnected"]


@dataclass(frozen=True, slots=True)
class Ticket:
    session: Session
    ticket_expires_at: int
    token: str = field(repr=False)


@dataclass(slots=True)
class _Lease:
    access: Access
    deadline: float
    expires_at: int
    digest: bytes | None = None
    ticket_deadline: float = 0


class SessionHub:
    """A trusted issuer and its Router. Never infer a business role from a peer ID."""

    def __init__(
        self,
        credentials: Iterable[Credential],
        *,
        services: Iterable[str],
        limit: int = 128,
        ticket_ttl: int = 30,
        max_ttl: int = 3600,
    ):
        peers = tuple(credentials)
        self._static = frozenset(c.identity for c in peers)
        self.services = frozenset(services)
        if len(self._static) != len(peers) or not self.services <= self._static:
            raise ValueError("Duplicate peer or unknown service")
        if any(not c.targets <= self._static for c in peers):
            raise ValueError("Unknown static target")
        if any(type(n) is not int or n < 1 for n in (limit, ticket_ttl, max_ttl)):
            raise ValueError("Positive integer session limits required")
        self.limit = limit
        self.max_ttl = max_ttl
        self.ticket_ttl = ticket_ttl
        self._leases: dict[str, _Lease] = {}
        self._tickets: dict[bytes, str] = {}
        self._changed = asyncio.Event()
        self._worker: asyncio.Task | None = None
        self.router = Router(
            peers,
            capacity=len(peers) + limit,
            authenticate=self._authenticate,
            permits=self._permits,
            presence=self._presence,
        )

    async def __aenter__(self) -> Self:
        if self._worker is not None:
            raise RuntimeError("Session hub is already running")
        self._worker = asyncio.create_task(self._expire(), name="gateway-expiry")
        return self

    async def __aexit__(self, *exc):
        assert self._worker is not None
        self._worker.cancel()
        try:
            with suppress(asyncio.CancelledError):
                await self._worker
        finally:
            self._worker = None
            self._tickets.clear()
            self._leases.clear()
            await self.router.shutdown()

    def _ttl(self, seconds: int):
        if type(seconds) is not int or not 1 <= seconds <= self.max_ttl:
            raise AdmissionError("invalid_ttl")

    def _lease(self, peer_id: str) -> _Lease:
        lease = self._leases.get(peer_id)
        if lease is None or lease.deadline <= time.monotonic():
            raise AdmissionError("session_not_found")
        return lease

    def _view(self, lease: _Lease) -> Session:
        peer = lease.access.identity
        if peer in self.router.connected:
            state = "connected"
        elif lease.digest and time.monotonic() < lease.ticket_deadline:
            state = "pending"
        else:
            state = "disconnected"
        return Session(peer, tuple(sorted(lease.access.targets)), lease.expires_at, state)

    def get(self, peer_id: str) -> Session:
        return self._view(self._lease(peer_id))

    def issue(self, targets: Iterable[str], *, ttl: int) -> Ticket:
        if self._worker is None or self._worker.done():
            raise RuntimeError("Start SessionHub with async with before issuing tickets")
        self._ttl(ttl)
        if isinstance(targets, (str, bytes)):
            raise AdmissionError("target_not_allowed")
        allowed = frozenset(targets)
        if not allowed or not allowed <= self.services:
            raise AdmissionError("target_not_allowed")
        if len(self._leases) >= self.limit:
            raise AdmissionError("session_limit")
        peer = "peer-" + secrets.token_hex(16)
        if peer in self._static or peer in self._leases:
            raise AdmissionError("identity_conflict")
        lease = _Lease(Access(peer, allowed), time.monotonic() + ttl, _milliseconds() + ttl * 1000)
        self._leases[peer] = lease
        self._changed.set()
        return self._mint(lease)

    def renew(self, peer_id: str, *, ttl: int) -> Session:
        """Extend from now. Shorter requests never truncate an existing lease."""
        self._ttl(ttl)
        lease = self._lease(peer_id)
        deadline = time.monotonic() + ttl
        if deadline > lease.deadline:
            lease.deadline = deadline
            lease.expires_at = _milliseconds() + ttl * 1000
            self._changed.set()
        return self._view(lease)

    def reissue(self, peer_id: str) -> Ticket:
        lease = self._lease(peer_id)
        if peer_id in self.router.connected:
            raise AdmissionError("already_connected")
        return self._mint(lease)

    def _mint(self, lease: _Lease) -> Ticket:
        self._consume(lease)
        token = secrets.token_urlsafe(32)
        lease.digest = sha256(token.encode()).digest()
        self._tickets[lease.digest] = lease.access.identity
        lease.ticket_deadline = min(lease.deadline, time.monotonic() + self.ticket_ttl)
        expires = min(lease.expires_at, _milliseconds() + self.ticket_ttl * 1000)
        return Ticket(self._view(lease), expires, token)

    def _consume(self, lease: _Lease):
        if lease.digest is not None:
            self._tickets.pop(lease.digest, None)
            lease.digest = None

    def _authenticate(self, token: str) -> Access | None:
        peer = self._tickets.get(sha256(token.encode()).digest())
        lease = self._leases.get(peer) if peer else None
        if lease and time.monotonic() < lease.ticket_deadline:
            return lease.access
        return None

    def _presence(self, identity: str, online: bool):
        # Router validates the claimed identity and capacity before attaching.
        # Consuming on attach avoids burning a ticket on a failed handshake.
        if online and (lease := self._leases.get(identity)):
            self._consume(lease)

    def _permits(self, source: Access, target: Access) -> bool:
        if source.identity in self._static and target.identity in self._static:
            return target.identity in source.targets
        peer, service = (target, source) if source.identity in self._static else (source, target)
        lease = self._leases.get(peer.identity)
        return bool(
            lease
            and lease.access == peer
            and time.monotonic() < lease.deadline
            and service.identity in self.services
            and service.identity in peer.targets
        )

    async def revoke(self, peer_id: str):
        """Invalidate the permission synchronously, then release the network connection."""
        if lease := self._leases.pop(peer_id, None):
            self._consume(lease)
            self._changed.set()
            await self.router.disconnect(peer_id)

    async def _expire(self):
        while True:
            self._changed.clear()
            now = time.monotonic()
            expired = [key for key, item in self._leases.items() if item.deadline <= now]
            if expired:
                await asyncio.gather(*(self.revoke(key) for key in expired))
                continue
            deadline = min((item.deadline for item in self._leases.values()), default=None)
            try:
                async with asyncio.timeout(None if deadline is None else deadline - now):
                    await self._changed.wait()
            except TimeoutError:
                continue


def _milliseconds() -> int:
    return time.time_ns() // 1_000_000
