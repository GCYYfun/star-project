"""Host the private development mailbox. Identity and allowed destinations come from the host."""

import asyncio
from collections.abc import Callable, Mapping
from contextlib import suppress
from dataclasses import dataclass

from aiohttp import WSMsgType, web
from pydantic import ValidationError
from star_world_protocol import Envelope, mailbox


@dataclass(frozen=True)
class Grant:
    identity: str
    targets: frozenset[str]


class Session:
    def __init__(self, hub: mailbox.Hub, grant: Grant, socket: web.WebSocketResponse):
        self.hub = hub
        self.grant = grant
        self.socket = socket
        self.inflight: Envelope | None = None
        self.confirmed = asyncio.Event()

    async def _deliver(self) -> None:
        while True:
            self.inflight = await self.hub.next(self.grant.identity)
            self.confirmed.clear()
            await self.socket.send_str(
                mailbox.frames.Delivery(event=self.inflight).model_dump_json()
            )
            await self.confirmed.wait()

    def _handle(self, command: mailbox.frames.Submit | mailbox.frames.Ack) -> str:
        if isinstance(command, mailbox.frames.Submit):
            event = command.event
            if event.sender != self.grant.identity or event.to not in self.grant.targets:
                raise mailbox.RouteError("forbidden")
            self.hub.submit(event)
            return event.id
        current = self.inflight
        if not current or (current.id, current.sender) != (command.id, command.sender):
            raise mailbox.RouteError("unknown_delivery")
        self.hub.confirm(self.grant.identity, command.sender, command.id)
        self.inflight = None
        self.confirmed.set()
        return command.id

    async def run(self) -> None:
        await self.socket.send_str(
            mailbox.frames.Ready(identity=self.grant.identity).model_dump_json()
        )
        pump = asyncio.create_task(self._deliver())
        try:
            async for packet in self.socket:
                if packet.type != WSMsgType.TEXT:
                    break
                try:
                    event_id = self._handle(mailbox.frames.command.validate_json(packet.data))
                    response = mailbox.frames.Receipt(id=event_id)
                except ValidationError:
                    response = mailbox.frames.Error(reason="invalid_frame")
                except mailbox.RouteError as exc:
                    response = mailbox.frames.Error(reason=str(exc))
                await self.socket.send_str(response.model_dump_json())
        finally:
            pump.cancel()
            with suppress(asyncio.CancelledError, ConnectionError):
                await pump


def hub_app(
    hub: mailbox.Hub,
    grants: Mapping[str, Grant],
    *,
    origins: frozenset[str] = frozenset(),
    authenticate: Callable[[str], Grant | None] | None = None,
    presence: Callable[[str, bool], None] | None = None,
) -> web.Application:
    active: dict[str, web.WebSocketResponse] = {}

    async def shutdown(_app: web.Application):
        # Drain readers and their presence callbacks before the host closes its mailbox.Hub.
        await asyncio.gather(*(ws.close(code=1001) for ws in list(active.values())))

    async def endpoint(request: web.Request):
        if "Origin" in request.headers and request.headers["Origin"] not in origins:
            raise web.HTTPForbidden()
        ws = web.WebSocketResponse(max_msg_size=mailbox.MAX_EVENT_BYTES + 1024, heartbeat=20)
        await ws.prepare(request)
        try:
            async with asyncio.timeout(5):
                token = mailbox.frames.Connect.model_validate_json(await ws.receive_str()).token
            grant = grants.get(token)
            if grant is None and authenticate is not None:
                grant = authenticate(token)
            if not grant:
                raise mailbox.RouteError("unauthorized")
            if grant.identity in active:
                raise mailbox.RouteError("already_connected")
        except (ValueError, TypeError, TimeoutError, mailbox.RouteError) as exc:
            reason = str(exc) if isinstance(exc, mailbox.RouteError) else "invalid_handshake"
            if not ws.closed:
                await ws.send_str(mailbox.frames.Error(reason=reason).model_dump_json())
            return ws
        active[grant.identity] = ws
        try:
            if presence:
                presence(grant.identity, True)
            await Session(hub, grant, ws).run()
        finally:
            del active[grant.identity]
            if presence:
                presence(grant.identity, False)
        return ws

    app = web.Application()
    app.on_shutdown.append(shutdown)
    app.router.add_get("/swp", endpoint)
    return app
