"""Compose a complete gateway from validated deployment settings and independent secrets."""

import os
from contextlib import AsyncExitStack, asynccontextmanager
from pathlib import Path

from aiohttp import ClientSession
from star_model import Echo, Model
from star_world_protocol import SUBPROTOCOL, Credential, Router, quic

from .configuration import Settings
from .control import Binding, control_app
from .deployment import assemble
from .hosting import HTTP, InteractionQUIC, ObservationQUIC, gateway, listen
from .http import model_app
from .router import router_app
from .sessions import SessionHub


def _secret(name):
    if (value := os.environ.get(name)) and value.strip():
        return value
    raise ValueError(f"Missing environment variable {name}")


@asynccontextmanager
async def serve(settings: Settings, folder: Path):
    settings.check()
    used = {os.getenv("OPENAI_API_KEY")}

    def credential(name):
        key = _secret(name)
        # Several routes can share one provider account. Gateway admission
        # always has a different secret, including under a different env name.
        if name != "OPENAI_API_KEY" and key == os.getenv("OPENAI_API_KEY"):
            raise ValueError("Use a dedicated credential for external providers")
        used.add(key)
        return key

    def unique(name):
        token = _secret(name)
        if token in used or name == "OPENAI_API_KEY":
            raise ValueError("Each gateway credential must be independent")
        used.add(token)
        return token

    control = settings.control
    async with AsyncExitStack() as stack:
        session = await stack.enter_async_context(ClientSession())
        listeners = {}
        managed: dict[str, SessionHub] = {}
        if settings.http is not None:
            routes = settings.publications()
            if routes:
                model = assemble(session, routes, settings.default_model, credential)
            else:
                model = Model(Echo())
            http = model_app(
                model, token=unique("STAR_GATEWAY_TOKEN"), concurrency=settings.concurrency
            )
            listeners["http"] = HTTP(http, settings.http)
        admin = unique("STAR_GATEWAY_ADMIN_TOKEN") if control else None
        if settings.interaction is not None or settings.observation is not None:
            tls = quic.ServerTLS(*quic.local_certificate(folder))

        for binding, port, entries in settings.interactions():
            credentials = [
                Credential(e.identity, unique(e.token_env), frozenset(e.targets)) for e in entries
            ]
            services = {e.identity for e in entries if e.accepts_dynamic}
            if services and control:
                hub = SessionHub(
                    credentials,
                    services=services,
                    limit=control.limit,
                    ticket_ttl=control.ticket_ttl,
                    max_ttl=control.max_ttl,
                )
                managed[binding] = await stack.enter_async_context(hub)
                router = hub.router
            else:
                router = Router(credentials)
            listeners[binding] = (
                HTTP(router_app(router, origins=frozenset(settings.websocket_origins)), port)
                if binding == "ws"
                else InteractionQUIC(
                    router, port, tls, quic.Encoding(settings.interaction_encoding)
                )
            )
        if settings.observation is not None:
            collector = quic.Collector(
                [
                    quic.ObservationGrant(
                        g.identity,
                        unique(g.token_env),
                        write=frozenset(g.write),
                        read=frozenset(g.read),
                        runtimes=frozenset(g.runtimes),
                        snapshots=frozenset(g.snapshots),
                    )
                    for g in settings.observer
                ],
                encoding=quic.Encoding(settings.observation_encoding),
            )
            listeners["observation"] = ObservationQUIC(collector, settings.observation, tls)
        ports = await stack.enter_async_context(gateway(**listeners))
        if control and admin:
            protocols = {
                "ws": SUBPROTOCOL,
                "quic": quic.INTERACTION_PB1
                if settings.interaction_encoding == "pb1"
                else quic.INTERACTION,
            }
            bindings = {
                key: Binding(hub, ports[key], protocols[key]) for key, hub in managed.items()
            }
            # Publish provisionable endpoints only after all data listeners are bound.
            ports["control"] = await stack.enter_async_context(
                listen(control_app(bindings, token=admin), control.port)
            )
        yield ports
