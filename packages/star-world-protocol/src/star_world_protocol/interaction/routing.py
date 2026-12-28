"""Transport-independent interaction routing. Business state lives in peers."""

import asyncio
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field
from typing import Protocol

from .codec import Packet, require, watch_packet


@dataclass(frozen=True)
class Access:
    identity: str
    targets: frozenset[str]


@dataclass(frozen=True)
class Credential:
    identity: str
    token: str = field(repr=False)
    targets: frozenset[str]

    @property
    def grant(self):
        return Access(self.identity, self.targets)


class Port(Protocol):
    access: Access
    protocol: str

    def offer(self, packet: Packet, raw: str | bytes) -> bool: ...
    async def close(self): ...


class Router:
    """One authenticated binding per identity. Each endpoint explicitly permits the other."""

    def __init__(
        self,
        credentials: Iterable[Credential],
        *,
        identity="router",
        capacity=256,
        authenticate: Callable[[str], Access | None] | None = None,
        permits: Callable[[Access, Access], bool] | None = None,
        presence: Callable[[str, bool], None] | None = None,
    ):
        self.identity = identity
        self.capacity = capacity
        self._ports: dict[str, Port] = {}
        self._accounts = {}
        self._revoked = set()
        for item in credentials:
            require(
                item.token
                and item.identity
                and item.identity != identity
                and item.token not in self._accounts,
                "invalid_credential",
            )
            self._accounts[item.token] = item.grant
        self.authenticate = authenticate
        self.permits = permits or (lambda source, target: target.identity in source.targets)
        self.presence = presence

    @property
    def connected(self):
        return frozenset(self._ports)

    def current(self, port: Port) -> bool:
        """Match this exact admission, even when an identity has since reconnected."""
        return self._ports.get(port.access.identity) is port

    def authorize(self, identity, token):
        access = self._accounts.get(token)
        if access is None and self.authenticate:
            access = self.authenticate(token)
        require(
            access
            and access.identity == identity
            and identity != self.identity
            and identity not in self._revoked,
            "unauthorized",
        )
        require(identity not in self._ports, "already_connected")
        require(len(self._ports) < self.capacity, "resource_limit")
        return access

    def attach(self, port: Port):
        key = port.access.identity
        require(key not in self._ports, "already_connected")
        require(key not in self._revoked, "unauthorized")
        require(len(self._ports) < self.capacity, "resource_limit")
        self._ports[key] = port
        if self.presence:
            self.presence(key, True)

    def detach(self, port: Port):
        key = port.access.identity
        if self._ports.get(key) is port:
            del self._ports[key]
            if self.presence:
                self.presence(key, False)

    async def disconnect(self, identity):
        """Close the current binding while allowing a new authenticated session."""
        if port := self._ports.get(identity):
            self.detach(port)
            await port.close()

    async def revoke(self, identity):
        self._revoked.add(identity)
        await self.disconnect(identity)

    async def shutdown(self):
        await asyncio.gather(*(p.close() for p in list(self._ports.values())))

    def destination(self, port: Port, p: Packet):
        require(self._ports.get(p.sender) is port, "sender_mismatch")
        target = self._ports.get(p.recipient)
        require(
            target
            and self.permits(port.access, target.access)
            and self.permits(target.access, port.access),
            "unavailable",
        )
        require(target.protocol == port.protocol, "incompatible_binding")
        if watch_packet(p):
            require(
                getattr(port, "watch_enabled", False) and getattr(target, "watch_enabled", False),
                "unsupported_operation",
            )
        return target

    def forward(self, port: Port, p: Packet, raw: str | bytes):
        require(p.family != "system" or p.verb == "delivery_error", "reserved_message")
        target = self.destination(port, p)
        require(target.offer(p, raw), "resource_limit")
