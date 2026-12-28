"""Explicit QUIC stream boundaries, common to both json1 protocols."""

import asyncio
import logging
from collections.abc import Awaitable, Callable
from contextlib import asynccontextmanager, suppress
from functools import partial

from aioquic.asyncio import QuicConnectionProtocol, connect
from aioquic.asyncio.server import QuicServer
from aioquic.quic import events
from aioquic.quic.connection import stream_is_client_initiated

from ..interaction.codec import MAX_BYTES, Invalid, require
from .framing import Kind, frame, preface, read_frame, varint
from .tls import ServerTLS, Target

_log = logging.getLogger(__name__)
type StreamHandler = Callable[["Connection", Kind, int, asyncio.StreamReader], Awaitable[None]]


class Reader(asyncio.StreamReader):
    """Account for unread bytes, including partial frames, across all streams."""

    def __init__(self, owner):
        super().__init__(limit=MAX_BYTES + 32)
        self.owner = owner
        self.pending = 0

    def feed_data(self, data):
        self.owner.pending += len(data)
        self.pending += len(data)
        super().feed_data(data)

    async def readexactly(self, n):
        value = await super().readexactly(n)
        self.owner.pending -= n
        self.pending -= n
        return value


class Connection(QuicConnectionProtocol):
    """Separate tasks for incoming streams, one persistent ordered DELIVERY per direction."""

    def __init__(self, quic, *, handler: StreamHandler, alpn: str, on_close, stream_handler=None):
        super().__init__(quic)
        self.wire = quic
        self.alpn = alpn
        self.handler = handler
        self.on_close = on_close
        self.incoming: dict[int, Reader] = {}
        self.tasks: set[asyncio.Task] = set()
        self.pending = 0
        self.delivery: int | None = None
        self.dead = False
        self.ready = asyncio.Event()
        self.connected = asyncio.Event()

    def quic_event_received(self, event):
        if isinstance(event, events.HandshakeCompleted):
            if event.alpn_protocol != self.alpn:
                self.close(1, "Wrong ALPN")
                return
            self.connected.set()
        elif isinstance(event, events.StreamDataReceived):
            stream = event.stream_id
            if stream not in self.incoming:
                # open() registers local exchanges before writing. A late reply
                # after cancellation is never the preface of a new request.
                if stream_is_client_initiated(stream) == self.wire.configuration.is_client:
                    return
                if len(self.incoming) >= 96 or len(self.tasks) >= 96:
                    self.close(1, "Stream capacity reached")
                    return
                reader = self.incoming[stream] = Reader(self)
                task = asyncio.create_task(self._serve(stream, reader))
                self.tasks.add(task)
                task.add_done_callback(self.tasks.discard)
            reader = self.incoming[stream]
            if self.pending + len(event.data) > 16 * MAX_BYTES:
                self.close(1, "Buffer capacity reached")
                return
            reader.feed_data(event.data)
            if event.end_stream:
                reader.feed_eof()
        elif isinstance(event, events.StreamReset):
            if stream := self.incoming.get(event.stream_id):
                stream.set_exception(ConnectionError("Stream reset"))
        elif isinstance(event, events.ConnectionTerminated):
            self.retire()

    def retire(self):
        if self.dead:
            return
        self.dead = True
        self.on_close(self)
        for reader in self.incoming.values():
            reader.feed_eof()
        for task in list(self.tasks):
            task.cancel()

    def forget(self, stream):
        if reader := self.incoming.pop(stream, None):
            self.pending -= reader.pending

    def abort(self, stream):
        with suppress(ValueError):
            self.wire.stop_stream(stream, 1)
        if not stream & 2:
            with suppress(ValueError):
                self.wire.reset_stream(stream, 1)
        self.transmit()

    async def _serve(self, stream, reader):
        kind = None
        try:
            async with asyncio.timeout(6):
                await self.connected.wait()
                kind = await preface(reader, stream)
                if kind != Kind.CONTROL:
                    await self.ready.wait()
            await self.handler(self, kind, stream, reader)
        except (Invalid, ValueError, TimeoutError, asyncio.IncompleteReadError, ConnectionError):
            if not self.dead:
                self.abort(stream)
        except Exception:
            _log.exception("Unexpected QUIC stream handler error")
            if not self.dead:
                self.abort(stream)
        finally:
            self.forget(stream)
            if kind == Kind.CONTROL and not self.dead:
                self.close()

    def write(self, stream: int, data: bytes, *, fin=False):
        if self.dead:
            raise ConnectionError("Connection closed")
        self.wire.send_stream_data(stream, data, end_stream=fin)
        self.transmit()

    def open(self, kind: Kind, data: bytes):
        uni = kind == Kind.DELIVERY
        stream = self.wire.get_next_available_stream_id(is_unidirectional=uni)
        if not uni:
            require(len(self.incoming) < 96, "resource_limit")
            self.incoming[stream] = Reader(self)
        self.write(stream, varint(kind) + frame(data), fin=kind == Kind.EXCHANGE)
        return stream

    def deliver(self, data: bytes):
        if self.delivery is None:
            self.delivery = self.open(Kind.DELIVERY, data)
        else:
            self.write(self.delivery, frame(data))

    async def exchange(self, data: bytes, budget: float) -> bytes:
        return await self.read_exchange(self.open(Kind.EXCHANGE, data), budget)

    async def read_exchange(self, stream: int, budget: float) -> bytes:
        """Read and retire a locally opened EXCHANGE stream."""
        reader = self.incoming[stream]
        try:
            async with asyncio.timeout(budget):
                result = await read_frame(reader)
                require(await reader.read(1) == b"", "unexpected_tail")
                return result
        except BaseException:
            # The request already ended with FIN. Resetting it after the stream
            # was retired can announce a conflicting final size. An empty FIN
            # is normal when a forwarding error is reported on CONTROL.
            if not self.dead and not reader.at_eof():
                with suppress(ValueError):
                    self.wire.stop_stream(stream, 1)
                    self.transmit()
            raise
        finally:
            self.forget(stream)


@asynccontextmanager
async def dial(target: Target, alpn: str, handler: StreamHandler, on_close):
    factory = partial(Connection, handler=handler, alpn=alpn, on_close=on_close)
    async with connect(
        target.host, target.port, configuration=target.configure(alpn), create_protocol=factory
    ) as conn:
        try:
            yield conn
        finally:
            conn.retire()
            await asyncio.gather(*conn.tasks, return_exceptions=True)


@asynccontextmanager
async def listen_at(
    host: str, port: int, tls: ServerTLS, alpn: str, handler: StreamHandler, on_close
):
    connections: set[Connection] = set()

    def closed(conn):
        connections.discard(conn)
        on_close(conn)

    def create(quic, **kwargs):
        conn = Connection(quic, handler=handler, alpn=alpn, on_close=closed, **kwargs)
        connections.add(conn)
        return conn

    factory = partial(QuicServer, configuration=tls.configure(alpn), create_protocol=create)
    transport, server = await asyncio.get_running_loop().create_datagram_endpoint(
        factory, local_addr=(host, port)
    )
    try:
        yield transport.get_extra_info("sockname")[1]
    finally:
        active = list(connections)
        for conn in active:
            conn.retire()
        await asyncio.gather(
            *(task for conn in active for task in conn.tasks), return_exceptions=True
        )
        server.close()
