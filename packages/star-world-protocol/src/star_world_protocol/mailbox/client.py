"""Async SWP client. A receipt confirms the Hub write, not business execution."""

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress

from aiohttp import ClientSession, ClientWebSocketResponse, WSMsgType

from ..events import Envelope, Payload
from . import frames
from .hub import MAX_EVENT_BYTES, RouteError


class Client:
    def __init__(self, identity: str, ws: ClientWebSocketResponse):
        self.identity = identity
        self._ws = ws
        self._inbox = asyncio.Queue[Envelope | None]()
        self._requests = asyncio.Lock()
        self._pending: asyncio.Future | None = None
        self._reader = asyncio.create_task(self._read())

    async def _read(self) -> None:
        try:
            async for message in self._ws:
                if message.type != WSMsgType.TEXT:
                    break
                frame = frames.response.validate_json(message.data)
                if isinstance(frame, frames.Delivery):
                    if frame.event.to != self.identity or not self._inbox.empty():
                        raise ConnectionError("unexpected delivery")
                    self._inbox.put_nowait(frame.event)
                elif self._pending and not self._pending.done():
                    self._pending.set_result(frame)
                else:
                    raise ConnectionError("unexpected response")
        finally:
            self._inbox.put_nowait(None)
            if self._pending and not self._pending.done():
                self._pending.set_result(None)

    async def _command(self, command: frames.Submit | frames.Ack, event_id: str) -> None:
        async with self._requests:
            if self._reader.done():
                raise ConnectionError("disconnected")
            self._pending = asyncio.get_running_loop().create_future()
            try:
                async with asyncio.timeout(10):
                    await self._ws.send_str(command.model_dump_json())
                    receipt = await self._pending
            except (TimeoutError, asyncio.CancelledError):
                # A late response must never be attributed to another command.
                await self._ws.close()
                raise
            finally:
                self._pending = None
            if isinstance(receipt, frames.Error):
                raise RouteError(receipt.reason)
            if not isinstance(receipt, frames.Receipt) or receipt.id != event_id:
                raise ConnectionError("missing receipt")

    async def send(self, event: Envelope) -> None:
        await self._command(frames.Submit(event=event), event.id)

    async def emit(self, to: str, body: Payload, *, reply_to: str | None = None) -> Envelope:
        event = Envelope.create(self.identity, to, body, reply_to=reply_to)
        await self.send(event)
        return event

    async def receive(self) -> Envelope:
        """Call ack after the handler has committed its effects."""
        if self._reader.done() and self._inbox.empty():
            raise ConnectionError("disconnected")
        event = await self._inbox.get()
        if event is None:
            raise ConnectionError("disconnected")
        return event

    async def ack(self, event: Envelope) -> None:
        await self._command(frames.Ack(sender=event.sender, id=event.id), event.id)


@asynccontextmanager
async def connect(url: str, token: str) -> AsyncIterator[Client]:
    async with (
        ClientSession() as session,
        session.ws_connect(url, heartbeat=20, max_msg_size=MAX_EVENT_BYTES + 1024) as ws,
    ):
        async with asyncio.timeout(5):
            await ws.send_str(frames.Connect(token=token).model_dump_json())
            reply = frames.response.validate_json(await ws.receive_str())
        if isinstance(reply, frames.Error):
            raise RouteError(reply.reason)
        if not isinstance(reply, frames.Ready):
            raise ConnectionError("expected ready")
        client = Client(reply.identity, ws)
        try:
            yield client
        finally:
            client._reader.cancel()
            with suppress(asyncio.CancelledError):
                await client._reader
