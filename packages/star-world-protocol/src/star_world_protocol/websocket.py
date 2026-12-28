"""WebSocket binding for SWP JSON 0.1."""

import asyncio
from contextlib import AsyncExitStack, suppress

from aiohttp import ClientSession, WSMsgType

from .interaction.codec import MAX_BYTES, SUBPROTOCOL, WATCH_PROTOCOL, Invalid, Packet, require, uid
from .interaction.peer import DeliveryError, Interaction, OutcomeUnknown


class Client(Interaction):
    """Use one async context for each authenticated WebSocket connection."""

    def __init__(
        self,
        uri: str,
        *,
        identity: str,
        token: str,
        router: str = "router",
        tools=(),
        events=(),
        timeout: float = 8,
        origin: str | None = None,
        db=None,
        executor=None,
        max_pending=64,
        max_handlers=16,
        capability_watch: bool = False,
    ):
        super().__init__(
            identity=identity,
            router=router,
            tools=tools,
            events=events,
            timeout=timeout,
            db=db,
            executor=executor,
            max_pending=max_pending,
            max_handlers=max_handlers,
        )
        self._protocols = [WATCH_PROTOCOL, SUBPROTOCOL] if capability_watch else [SUBPROTOCOL]
        self.uri = uri
        self.origin = origin
        self._token = token
        self._writer = asyncio.Lock()
        self._reader = None
        self._ws = None

    async def __aenter__(self):
        self._stack = AsyncExitStack()
        self._session = await self._stack.enter_async_context(ClientSession())
        self._stack.push_async_callback(self.shutdown)
        self._stack.push_async_callback(self._stop_reader)
        try:
            async with asyncio.timeout(self.timeout):
                self._ws = await self._session.ws_connect(
                    self.uri,
                    protocols=self._protocols,
                    max_msg_size=MAX_BYTES,
                    heartbeat=20,
                    origin=self.origin,
                )
                # Close before cancelling the reader. aiohttp can then wait for
                # the peer's CLOSE instead of treating cancellation as a lost socket.
                self._stack.push_async_callback(self._ws.close)
                require(self._ws.protocol in self._protocols, "wrong_subprotocol")
                self.watch_enabled = self._ws.protocol == WATCH_PROTOCOL
                key = uid()
                await self.send(
                    self.packet(
                        self.router,
                        "system",
                        "request",
                        {"request_id": key, "method": "connect", "input": {"token": self._token}},
                    )
                )
                first = Packet.decode(await self._ws.receive_str())
                require(
                    (
                        first.sender,
                        first.recipient,
                        first.family,
                        first.verb,
                        first.content.get("request_id"),
                    )
                    == (self.router, self.identity, "system", "response", key),
                    "bad_handshake",
                )
                if "error" in first.content:
                    raise DeliveryError(first.content["error"]["code"])
            self._reader = asyncio.create_task(self._read())
            return self
        except BaseException:
            await self._stack.aclose()
            raise

    async def __aexit__(self, *args):
        await self._stack.aclose()

    async def _stop_reader(self):
        if self._reader:
            self._reader.cancel()
            with suppress(asyncio.CancelledError, ConnectionError):
                await self._reader

    async def send(self, p):
        raw = p.encode()
        async with asyncio.timeout(self.timeout), self._writer:
            if self._closed.is_set():
                raise OutcomeUnknown("Connection closed")
            await self._ws.send_str(raw)

    async def _read(self):
        try:
            async for msg in self._ws:
                if msg.type != WSMsgType.TEXT:
                    break
                p = Packet.decode(msg.data)
                require(p.recipient == self.identity, "recipient_mismatch")
                try:
                    await self.dispatch(p)
                except Invalid as e:
                    self._report(e)
        except (ConnectionError, Invalid, TimeoutError) as e:
            self._report(e)
        finally:
            self.disconnected()
