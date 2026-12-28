"""Host one directory and the services supplied by its deployment on three SWP bindings."""

import asyncio
import secrets
from collections.abc import AsyncIterator, Awaitable, Callable, Mapping
from contextlib import AsyncExitStack, asynccontextmanager
from dataclasses import dataclass, field
from functools import partial
from hashlib import sha256
from pathlib import Path
from ssl import PEM_cert_to_DER_cert

from star_world_protocol import SUBPROTOCOL, Credential, Executor, Interaction, SWPClient, quic

from ..hosting import HTTP, InteractionQUIC, gateway, listen
from ..router import router_app
from ..sessions import SessionHub
from . import control, service
from .authority import Authority
from .store import storage

_HOST = "127.0.0.1"
_PROTOCOLS = {"ws": SUBPROTOCOL, "json1": quic.INTERACTION, "pb1": quic.INTERACTION_PB1}


@dataclass
class Provider:
    """One shared service with separate authenticated peers for each binding."""

    executor: Callable[[str], Executor]
    membership: Callable[[str], quic.Membership] | None = None
    collect: Callable[[dict[str, quic.Membership]], None] | None = None
    clients: dict[str, Interaction] = field(default_factory=dict, init=False)
    groups: dict[str, quic.Membership] = field(default_factory=dict, init=False)


async def _maintain(authority: Authority, providers: dict[str, Provider]) -> None:
    while True:
        await authority.collect()
        for provider in providers.values():
            if any(peer.closed for peer in provider.clients.values()):
                raise RuntimeError("An internal SWP service disconnected")
            if provider.collect:
                provider.collect(provider.groups)
        await asyncio.sleep(0.25)


@asynccontextmanager
async def host(
    path: Path,
    admin: str,
    routes: Mapping[str, str],
    configure: Callable[[Authority], dict[str, Provider]],
    *,
    probe: Callable[[str, str], Awaitable[bool]] | None = None,
    control_port: int = 0,
    ws: int = 0,
    json1: int = 0,
    pb1: int = 0,
    ttl: int = 120,
) -> AsyncIterator[dict[str, int]]:
    """Advertise only when each target has connected on every listener."""
    control.validate_admin(admin)
    if type(ttl) is not int or not 1 <= ttl <= 3600:
        raise ValueError("Expected TTL in 1..3600")
    if any(not 0 <= port <= 65535 for port in (control_port, ws, json1, pb1)):
        raise ValueError("Invalid port")
    if not routes or "directory" in routes.values():
        raise ValueError("Invalid module routes")
    identities = ("directory", *sorted(set(routes.values())))
    async with AsyncExitStack() as stack:
        db = stack.enter_context(storage(path))
        cert, key = quic.local_certificate(path.parent / "tls")
        fingerprint = sha256(PEM_cert_to_DER_cert(cert.read_text())).hexdigest()
        hubs, listeners, credentials = {}, {}, {}
        for binding, port in {"ws": ws, "json1": json1, "pb1": pb1}.items():
            accounts = [
                Credential(name, secrets.token_urlsafe(32), frozenset()) for name in identities
            ]
            credentials[binding] = accounts
            hub = hubs[binding] = await stack.enter_async_context(
                SessionHub(accounts, services=identities)
            )
            listeners[binding] = (
                HTTP(router_app(hub.router), port)
                if binding == "ws"
                else InteractionQUIC(
                    hub.router, port, quic.ServerTLS(cert, key), quic.Encoding(binding)
                )
            )

        authority = Authority(db, hubs, ttl, routes=routes)
        providers = dict(configure(authority))
        if providers.keys() != set(routes.values()):
            raise ValueError("Module routes must match the supplied services")
        providers["directory"] = Provider(
            lambda binding: service.executor(
                authority, binding, probe=partial(probe, binding) if probe else None
            )
        )
        ports = await stack.enter_async_context(gateway(**listeners))
        endpoints = {}
        for binding, port in ports.items():
            endpoints[binding] = {
                "host": _HOST,
                "port": port,
                "protocol": _PROTOCOLS[binding],
                **({"path": "/swp"} if binding == "ws" else {"certificate_sha256": fingerprint}),
            }
            for account in credentials[binding]:
                provider = providers[account.identity]
                auth = dict(
                    identity=account.identity,
                    token=account.token,
                    executor=provider.executor(binding),
                )
                if binding == "ws":
                    peer = SWPClient(f"ws://{_HOST}:{port}/swp", **auth)
                else:
                    group = None
                    if provider.membership:
                        group = provider.groups[binding] = provider.membership(binding)
                    peer = quic.Client(
                        quic.Target(_HOST, port, cert),
                        encoding=binding,
                        role="world" if group else "service",
                        membership=group,
                        **auth,
                    )
                provider.clients[binding] = await stack.enter_async_context(peer)

        app = control.application(authority, endpoints, admin)
        ports["control"] = await stack.enter_async_context(listen(app, control_port))
        async with asyncio.TaskGroup() as group:
            monitor = group.create_task(_maintain(authority, providers))
            try:
                yield ports
            finally:
                monitor.cancel()
