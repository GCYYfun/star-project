"""aiohttp host for SWP WebSocket JSON 0.1. No game-specific methods."""

import asyncio
from contextlib import suppress

from aiohttp import WSMsgType, web
from star_world_protocol import (
    SUBPROTOCOL,
    SWP_MAX_BYTES,
    WATCH_PROTOCOL,
    Access,
    Invalid,
    Packet,
    Router,
)


class WebSocketPort:
    protocol = SUBPROTOCOL

    def __init__(self, access: Access, socket: web.WebSocketResponse, capacity: int):
        self.access = access
        self.ws = socket
        self.watch_enabled = socket.ws_protocol == WATCH_PROTOCOL
        self.queue = asyncio.Queue(maxsize=capacity + 8)
        self.capacity = capacity

    def offer(self, p, raw):
        if self.ws.closed or self.queue.full():
            return False
        if self.queue.qsize() >= self.capacity and p.verb not in (
            "response",
            "outcome",
            "route_error",
            "delivery_error",
        ):
            return False
        self.queue.put_nowait(raw)
        return True

    async def drain(self):
        try:
            while True:
                body = await self.queue.get()
                async with asyncio.timeout(8):
                    await self.ws.send_str(body)
        except (ConnectionError, TimeoutError):
            await self.close()

    async def close(self):
        await self.ws.close(code=1001)

    async def run(self, router):
        writer = asyncio.create_task(self.drain())
        try:
            async for msg in self.ws:
                if msg.type != WSMsgType.TEXT:
                    break
                try:
                    p = Packet.decode(msg.data)
                except Invalid:
                    await self.ws.close(code=1007)
                    break
                try:
                    router.forward(self, p, msg.data)
                except Invalid as e:
                    diagnostic = Packet.create(
                        router.identity,
                        self.access.identity,
                        "system",
                        "route_error",
                        {
                            "related_envelope_id": p.id,
                            "delivery": "not_forwarded",
                            "error": {"code": str(e), "message": "Envelope was not forwarded."},
                        },
                    )
                    if not self.offer(diagnostic, diagnostic.encode()):
                        break
        finally:
            writer.cancel()
            with suppress(asyncio.CancelledError, ConnectionError):
                await writer


def router_app(router: Router, *, origins=frozenset(), capacity=64):
    async def endpoint(request: web.Request):
        if "Origin" in request.headers and request.headers["Origin"] not in origins:
            raise web.HTTPForbidden()
        protocols = [
            s.strip() for s in request.headers.get("Sec-WebSocket-Protocol", "").split(",")
        ]
        if SUBPROTOCOL not in protocols and WATCH_PROTOCOL not in protocols:
            raise web.HTTPBadRequest(text=f"Required WebSocket subprotocol {SUBPROTOCOL}")
        ws = web.WebSocketResponse(
            protocols=(WATCH_PROTOCOL, SUBPROTOCOL),
            max_msg_size=SWP_MAX_BYTES,
            heartbeat=20,
            compress=False,
            autoclose=False,
        )
        await ws.prepare(request)
        try:
            async with asyncio.timeout(5):
                p = Packet.decode(await ws.receive_str())
            if (p.family, p.verb, p.recipient) != ("system", "request", router.identity):
                raise Invalid()
        except (ValueError, TypeError, TimeoutError, ConnectionError):
            await ws.close(code=1008)
            return ws

        async def reply(**result):
            await ws.send_str(
                Packet.create(
                    router.identity,
                    p.sender,
                    "system",
                    "response",
                    {"request_id": p.content["request_id"], **result},
                ).encode()
            )

        try:
            grant = router.authorize(p.sender, p.content["input"]["token"])
            port = WebSocketPort(grant, ws, capacity)
            router.attach(port)
        except Invalid as e:
            await reply(error={"code": str(e), "message": "Connection refused."})
            return ws
        try:
            await reply(output={"version": "0.1"})
            await port.run(router)
        except ConnectionError:
            pass
        finally:
            # Acknowledge a graceful close only after the identity is reusable.
            router.detach(port)
            await ws.close(drain=False)
        return ws

    async def stop(_):
        await router.shutdown()

    app = web.Application()
    app.on_shutdown.append(stop)
    app.router.add_get("/swp", endpoint)
    return app
