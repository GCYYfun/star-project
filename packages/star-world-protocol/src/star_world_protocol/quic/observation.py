"""Observation with explicit instance grants, separate admission and bounded memory."""

import asyncio
from collections import deque
from collections.abc import Iterable
from dataclasses import dataclass, field

from ..interaction.codec import Invalid, Packet, dumps, loads, require, shape, strings
from ..interaction.routing import Credential, Router
from . import messages
from .channel import Channel
from .encoding import Binding, Encoding
from .framing import Kind, frame, read_frame
from .requests import Replies
from .server import Route, Service
from .snapshots import Readers, RuntimeViews, check_state, check_target, read_output, read_runtime
from .subscriptions import Subscription, Subscriptions
from .tls import Target


@dataclass(frozen=True)
class ObservationGrant:
    identity: str
    token: str = field(repr=False)
    write: frozenset[str] = frozenset()
    read: frozenset[str] = frozenset()
    runtimes: frozenset[str] = frozenset()
    snapshots: frozenset[str] = frozenset()


def validate(records):
    require(isinstance(records, list) and 0 < len(records) <= 128, "invalid_batch")
    for record in records:
        shape(record, "time_unix_ms kind data")
        require(record["kind"] == "log", "unsupported_record")
        shape(record["data"], "text")
        strings(record["data"], "text")
        t = record["time_unix_ms"]
        require(type(t) is int and t >= 0 and isinstance(record["data"], dict), "invalid_record")


class Collector(Service):
    observation = True

    def __init__(
        self,
        grants: Iterable[ObservationGrant],
        *,
        identity="collector",
        encoding: Encoding = Encoding.JSON,
        limit=512,
        budget=8 * 1024 * 1024,
    ):
        self.grants = {}
        self.records = deque()
        self.used = 0
        self.limit = limit
        self.budget = budget
        self._states: dict[str, tuple[Route, str]] = {}
        self._owners: dict[str, str] = {}
        sources: set[str] = set()
        for grant in grants:
            claims = grant.write | grant.runtimes
            require(
                grant.identity not in self.grants and not claims.intersection(sources),
                "ambiguous_authority",
            )
            require(
                all(isinstance(s, str) and s for s in claims | grant.read | grant.snapshots),
                "invalid_instance",
            )
            self.grants[grant.identity] = grant
            sources.update(claims)
            self._owners.update(dict.fromkeys(grant.runtimes, grant.identity))
        credentials = [Credential(g.identity, g.token, frozenset()) for g in self.grants.values()]
        super().__init__(Router(credentials, identity=identity), encoding=encoding)
        self.replies = Replies(self.binding)
        self.subscriptions = Subscriptions(self.binding, identity)

    def detach(self, conn):
        for instance, (route, _) in list(self._states.items()):
            if route.conn is conn:
                del self._states[instance]
        self.subscriptions.detach(conn)
        super().detach(conn)

    def last_state(self, instance: str) -> str | None:
        """Return only a notice from the current connection. This is not a snapshot."""
        current = self._states.get(instance)
        return current[1] if current and self.router.current(current[0]) else None

    async def _snapshot(self, viewer: Route, grant: ObservationGrant, args: dict):
        instance = check_target(args)
        require(instance in grant.snapshots and self.router.current(viewer), "forbidden")
        owner = self._owners.get(instance)
        target = next(
            (
                r
                for r in self.routes.values()
                if r.access.identity == owner and self.router.current(r)
            ),
            None,
        )
        require(target is not None, "runtime_unavailable")
        output = await read_runtime(self.binding, target, self.router.identity, instance)
        require(self.router.current(viewer) and self.router.current(target), "binding_changed")
        return {"output": output}

    def _append(self, grant, args):
        shape(args, "source_instance records")
        strings(args, "source_instance")
        source = args["source_instance"]
        require(source in grant.write, "forbidden")
        validate(args["records"])
        values = [dumps(record).encode() for record in args["records"]]
        size = sum(map(len, values))
        require(len(values) <= self.limit and size <= self.budget, "resource_limit")
        self.records.extend((source, record) for record in values)
        self.used += size
        while len(self.records) > self.limit or self.used > self.budget:
            self.used -= len(self.records.popleft()[1])
        self.subscriptions.publish(args)
        return {"accepted": len(values)}

    def deliver(self, route, p, raw):
        require(
            p.recipient == self.router.identity and p.family == "observe" and p.verb == "notice"
        )
        shape(p.content, "event data")
        if p.content["event"] == "runtime.state":
            data = p.content["data"]
            shape(data, "source_instance state")
            strings(data, "source_instance")
            source = data["source_instance"]
            require(
                self._owners.get(source) == route.access.identity and self.router.current(route),
                "forbidden",
            )
            self._states[source] = route, check_state(data["state"])
            return
        require(p.content["event"] == "records", "unknown_event")
        self._append(self.grants[route.access.identity], p.content["data"])

    async def exchange(self, route, p, raw):
        require(p.recipient == self.router.identity)
        grant = self.grants[route.access.identity]
        method, args = messages.request(p, Kind.EXCHANGE, observation=True)

        if p.family == "observe" and method == "runtime.snapshot":
            reply = await self.replies.relay(p, lambda: self._snapshot(route, grant, args))
            return self.binding.encode(reply, request=p)

        def dispatch():
            require(p.family == "observe", "unsupported_operation")
            if method == "telemetry.upload":
                return {"output": self._append(grant, args)}
            if method == "records.subscribe":
                shape(args, "source_instance")
                strings(args, "source_instance")
                source = args["source_instance"]
                require(source in grant.read, "forbidden")
                return {"output": self.subscriptions.add(route, source)}
            if method == "records.unsubscribe":
                shape(args, "subscription_id")
                strings(args, "subscription_id")
                return {"output": self.subscriptions.remove(route, args["subscription_id"])}
            require(method == "records.query", "unsupported_operation")
            shape(args, "source_instance limit")
            strings(args, "source_instance")
            source = args["source_instance"]
            require(source in grant.read, "forbidden")
            n = args["limit"]
            require(type(n) is int and 1 <= n <= 512, "invalid_limit")
            rows = [raw for key, raw in self.records if key == source][-n:]
            return {"output": {"records": [loads(r) for r in rows]}}

        reply = self.replies.handle(p, dispatch)
        if method == "records.subscribe" and "output" in reply.content:
            key = reply.content["output"]["subscription_id"]
            entry = self.subscriptions.targets.get(key)
            if entry is None or entry[0] is not route:
                # A replay from a previous connection must not resurrect authority.
                reply = messages.answer(p, error=messages.problem("subscription_closed"))
        return self.binding.encode(reply, request=p)


class Observer:
    """A submit-only notice, an acknowledged batch, and a scoped query are distinct."""

    def __init__(
        self,
        target: Target,
        *,
        identity: str,
        token: str,
        collector="collector",
        timeout=8,
        encoding: Encoding = Encoding.JSON,
        runtimes: Readers | None = None,
    ):
        self.identity = identity
        self.collector = collector
        self.binding = Binding(encoding, True)
        self.views = RuntimeViews(self.binding, runtimes or {})
        self.closed = asyncio.Event()
        self._subscriptions: dict[str, Subscription] = {}
        self._subscribing = 0
        self._early = deque(maxlen=8)
        hello = messages.query(identity, collector, "observe", "authenticate", {"token": token})
        self.channel = Channel(
            target, self.binding, hello, self._receive, self._deny, self._disconnect, timeout
        )

    def _disconnect(self):
        self.closed.set()
        for sub in self._subscriptions.values():
            sub._stop()
        self._subscriptions.clear()
        self._early.clear()

    async def _receive(self, conn, kind, stream, reader):
        if kind == Kind.EXCHANGE:
            request = self.binding.decode(await read_frame(reader))
            reply = self.views.answer(request, self.collector, self.identity)
            conn.write(stream, frame(reply), fin=True)
            return
        require(kind == Kind.DELIVERY, "unexpected_stream")
        while not reader.at_eof():
            packet = self.binding.decode(await read_frame(reader))
            require(
                packet.sender == self.collector
                and packet.recipient == self.identity
                and packet.family == "observe"
                and packet.verb == "notice",
                "unexpected_notice",
            )
            content = packet.content
            shape(content, "event data")
            require(content["event"] == "records", "unknown_event")
            data = content["data"]
            shape(data, "source_instance subscription_id records")
            strings(data, "source_instance subscription_id")
            validate(data["records"])
            key = data["subscription_id"]
            if sub := self._subscriptions.get(key):
                sub._deliver(data["source_instance"], data["records"])
            elif self._subscribing:
                # EXCHANGE response and DELIVERY may arrive on different streams.
                self._early.append(data)

    async def subscribe(self, source: str, *, capacity=8) -> Subscription:
        require(type(capacity) is int and 1 <= capacity <= 64, "invalid_capacity")
        require(len(self._subscriptions) + self._subscribing < 16, "resource_limit")
        self._subscribing += 1
        try:
            output = await self.channel.request(
                self.collector, "observe", "records.subscribe", {"source_instance": source}
            )
            shape(output, "subscription_id")
            strings(output, "subscription_id")
            key = output["subscription_id"]
            require(
                key not in self._subscriptions and not self.closed.is_set(), "invalid_subscription"
            )
            sub = Subscription(source, key, self._unsubscribe, capacity)
            for data in self._early:
                if data["subscription_id"] == key:
                    sub._deliver(data["source_instance"], data["records"])
            self._subscriptions[key] = sub
            return sub
        finally:
            self._subscribing -= 1
            if not self._subscribing:
                self._early.clear()

    async def _unsubscribe(self, key):
        if self._subscriptions.pop(key, None) is not None and not self.closed.is_set():
            output = await self.channel.request(
                self.collector, "observe", "records.unsubscribe", {"subscription_id": key}
            )
            shape(output)

    async def _deny(self, *_):
        raise Invalid("reverse_methods_disabled")

    async def __aenter__(self):
        await self.channel.__aenter__()
        return self

    async def __aexit__(self, *args):
        await self.channel.__aexit__(*args)

    async def state(self, source: str, state: str):
        """Submit a notice. This does not confirm that the receiver accepted it."""
        data = {"source_instance": source, "state": check_state(state)}
        strings(data, "source_instance")
        packet = Packet.create(
            self.identity,
            self.collector,
            "observe",
            "notice",
            {"event": "runtime.state", "data": data},
        )
        self.channel.conn.deliver(self.binding.encode(packet))

    async def snapshot(self, instance: str, *, request_id=None) -> str:
        args = {"target_instance": instance}
        check_target(args)
        output = await self.channel.request(
            self.collector, "observe", "runtime.snapshot", args, request_id
        )
        return read_output(output, instance)

    async def upload(self, source: str, records: list[dict]):
        validate(records)
        content = {"event": "records", "data": {"source_instance": source, "records": records}}
        packet = Packet.create(self.identity, self.collector, "observe", "notice", content)
        self.channel.conn.deliver(self.binding.encode(packet))

    async def upload_confirmed(self, source: str, records: list[dict], *, request_id=None):
        validate(records)
        output = await self.channel.request(
            self.collector,
            "observe",
            "telemetry.upload",
            {"source_instance": source, "records": records},
            request_id,
        )
        shape(output, "accepted")
        require(
            type(output["accepted"]) is int and output["accepted"] == len(records),
            "upload_unconfirmed",
        )
        return output["accepted"]

    async def query(self, source: str, limit=50):
        output = await self.channel.request(
            self.collector, "observe", "records.query", {"source_instance": source, "limit": limit}
        )
        shape(output, "records")
        records = output["records"]
        require(isinstance(records, list) and len(records) <= limit, "invalid_response")
        for record in records:
            validate([record])
        return records
