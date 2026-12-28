"""QUIC listeners. CONTROL authenticates the connection, EXCHANGE preserves its two legs."""

import asyncio
from collections.abc import Callable
from dataclasses import dataclass

from ..interaction.codec import WATCH_VERSION, Invalid, Packet, loads, require
from ..interaction.routing import Access, Router
from . import messages
from .encoding import Binding, Encoding
from .framing import Kind, frame, read_frame
from .tls import ServerTLS
from .transport import Connection, listen_at


def _diagnostic_copy(raw: bytes) -> dict:
    # Read the wire value before any SDK-local revision is supplied.
    envelope = loads(raw)
    if envelope["type"] == "system" and envelope["payload"]["type"] == "request":
        envelope["payload"]["content"]["input"].pop("token", None)
    return envelope


@dataclass
class Route:
    access: Access
    conn: Connection
    control: int
    protocol: str
    watch_enabled: bool = False

    def offer(self, packet, raw):
        if self.conn.dead:
            return False
        require(isinstance(raw, bytes), "incompatible_binding")
        self.conn.deliver(raw)
        return True

    async def close(self):
        self.conn.close()


class Service:
    """Protocol-specific handlers are admitted only after CONTROL has bound the source."""

    observation = False

    def __init__(
        self,
        router: Router,
        *,
        encoding=Encoding.JSON,
        on_json: Callable[[dict], None] | None = None,
        on_json_hop: Callable[[str, str, dict], None] | None = None,
    ):
        self.binding = Binding(encoding, self.observation)
        if (on_json is not None or on_json_hop is not None) and (
            self.observation or self.binding.encoding != Encoding.JSON
        ):
            raise ValueError("JSON tracing requires a json1 interaction listener")
        self.on_json = on_json
        self.on_json_hop = on_json_hop
        self.router = router
        self.routes: dict[Connection, Route] = {}
        self.started = set()

    def _observe(self, raw: bytes, source: str, target: str, *, hop_only: bool = False) -> None:
        # Keep both sinks isolated. A failed sink must never affect forwarding.
        if self.on_json_hop is not None:
            try:
                self.on_json_hop(source, target, _diagnostic_copy(raw))
            except Exception:
                self.on_json_hop = None
        if not hop_only and self.on_json is not None:
            try:
                self.on_json(_diagnostic_copy(raw))
            except Exception:
                self.on_json = None

    def listen(self, host, port, tls):
        return listen_at(host, port, tls, self.binding.alpn, self.handle, self.detach)

    def detach(self, conn):
        self.started.discard(conn)
        if route := self.routes.pop(conn, None):
            self.router.detach(route)

    async def handle(self, conn, kind, stream, reader):
        if kind == Kind.CONTROL:
            require(conn not in self.started, "duplicate_control")
            self.started.add(conn)
            try:
                await self.control(conn, stream, reader)
            finally:
                self.detach(conn)
            return
        route = self.routes.get(conn)
        require(route, "not_authenticated")
        if kind == Kind.EXCHANGE:
            async with asyncio.timeout(10):
                raw = await read_frame(reader)
                p = self.binding.decode(raw)
                messages.request(p, kind, observation=self.observation)
                require(p.sender == route.access.identity, "sender_mismatch")
                answer = await self.exchange(route, p, raw)
                if answer is not None:
                    conn.write(stream, frame(answer), fin=True)
                    self._observe(answer, self.router.identity, route.access.identity)
                else:
                    conn.write(stream, b"", fin=True)
            return
        while not reader.at_eof():
            raw = await read_frame(reader)
            p = self.binding.decode(raw)
            require(p.sender == route.access.identity, "sender_mismatch")
            self.deliver(route, p, raw)

    async def control(self, conn, stream, reader):
        async with asyncio.timeout(6):
            raw = await read_frame(reader)
            p = self.binding.decode(raw)
            method, args = messages.request(p, Kind.CONTROL, observation=self.observation)
            require(
                p.recipient == self.router.identity
                and method == ("authenticate" if self.observation else "connect")
            )
            try:
                watch = not self.observation and WATCH_VERSION in args["versions"]
                require(
                    self.observation or watch or "0.4" in args["versions"], "unsupported_version"
                )
                access = self.router.authorize(p.sender, args["token"])
                route = Route(access, conn, stream, self.binding.alpn, watch)
                self.router.attach(route)
                self.routes[conn] = route
            except Invalid as e:
                failure = messages.answer(p, error=messages.problem(str(e)))
                conn.write(stream, frame(self.binding.encode(failure, request=p)), fin=True)
                return
            reply = messages.answer(
                p, output={} if self.observation else {"version": WATCH_VERSION if watch else "0.4"}
            )
            encoded = self.binding.encode(reply, request=p)
            self._observe(raw, access.identity, self.router.identity)
            conn.write(stream, frame(encoded))
            self._observe(encoded, self.router.identity, access.identity)
            conn.ready.set()
        while not reader.at_eof():
            other = self.binding.decode(await read_frame(reader))
            require(other.sender == p.sender and other.recipient == p.recipient)
            method, _ = messages.request(other, Kind.CONTROL, observation=self.observation)
            if method == "close":
                ack = messages.answer(other, output={})
                conn.write(stream, frame(self.binding.encode(ack, request=other)), fin=True)
                return
            if other.content == p.content:
                result = messages.answer(other, output=reply.content["output"])
            else:
                result = messages.answer(
                    other,
                    error=messages.problem(
                        "request_conflict"
                        if other.content["request_id"] == p.content["request_id"]
                        else "already_authenticated"
                    ),
                )
            conn.write(stream, frame(self.binding.encode(result, request=other)))

    def error(self, route, p, code, *, uncertain=False):
        diagnostic = Packet.create(
            self.router.identity,
            route.access.identity,
            "system",
            "route_error",
            {
                "related_envelope_id": p.id,
                "delivery": "unknown" if uncertain else "not_forwarded",
                "error": messages.problem(code),
            },
        )
        route.conn.write(route.control, frame(self.binding.encode(diagnostic)))

    async def exchange(self, route, p, raw):
        hub = self.router.identity
        try:
            target = self.router.destination(route, p)
            require(isinstance(target, Route), "incompatible_binding")
        except Invalid as e:
            self.error(route, p, str(e))
            return None
        try:
            self._observe(raw, route.access.identity, hub)
            stream = target.conn.open(Kind.EXCHANGE, raw)
            self._observe(raw, hub, target.access.identity, hop_only=True)
            answer = await target.conn.read_exchange(stream, 6)
            messages.pair(
                p,
                self.binding.decode(answer, request=p),
                native=self.binding.encoding is Encoding.PROTOBUF,
            )
            require(self.router.destination(route, p) is target, "binding_changed")
            self._observe(answer, target.access.identity, hub, hop_only=True)
            return answer
        except (Invalid, ConnectionError, TimeoutError, asyncio.IncompleteReadError):
            self.error(route, p, "downstream_unconfirmed", uncertain=True)
            return None

    def deliver(self, route, p, raw):
        messages.delivery(p, native=self.binding.encoding is Encoding.PROTOBUF)
        try:
            self._observe(raw, route.access.identity, self.router.identity, hop_only=True)
            self.router.forward(route, p, raw)
            self._observe(raw, self.router.identity, p.recipient)
        except Invalid as e:
            self.error(route, p, str(e))
        except ConnectionError:
            self.error(route, p, "downstream_unconfirmed", uncertain=True)


def listen(
    router: Router,
    host: str,
    port: int,
    *,
    tls: ServerTLS,
    encoding: Encoding = Encoding.JSON,
    on_json: Callable[[dict], None] | None = None,
    on_json_hop: Callable[[str, str, dict], None] | None = None,
):
    """Listen with a dedicated Router. Optional json1 diagnostics are for trusted demos.

    The synchronous callback sees copies of successful connect, routed exchange and
    forwarded delivery envelopes. Only the connect credential is removed. Other
    application data can be private. on_json_hop separately reports (source,
    target, envelope) for validated input and successful local writes. A write
    does not prove receipt. A callback exception disables only that callback.
    """
    service = Service(router, encoding=encoding, on_json=on_json, on_json_hop=on_json_hop)
    return service.listen(host, port, tls)
