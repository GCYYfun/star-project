"""Live observation is scoped to one connection. It never promises cursor recovery."""

import asyncio
from collections import deque
from collections.abc import Awaitable, Callable

from ..interaction.codec import Packet, require, uid


class Subscriptions:
    """Only a connection that has read access may receive future records."""

    def __init__(self, binding, identity):
        self.binding = binding
        self.identity = identity
        self.targets = {}

    def add(self, route, source):
        require(len(self.targets) < 256, "resource_limit")
        require(sum(r is route for r, _ in self.targets.values()) < 16, "resource_limit")
        key = uid()
        self.targets[key] = (route, source)
        return {"subscription_id": key}

    def remove(self, route, key):
        entry = self.targets.get(key)
        require(entry and entry[0] is route, "unknown_subscription")
        del self.targets[key]
        return {}

    def detach(self, conn):
        for key, (route, _) in list(self.targets.items()):
            if route.conn is conn:
                del self.targets[key]

    def publish(self, batch):
        for key, (route, source) in list(self.targets.items()):
            if source != batch["source_instance"]:
                continue
            content = {"event": "records", "data": {**batch, "subscription_id": key}}
            packet = Packet.create(
                self.identity, route.access.identity, "observe", "notice", content
            )
            try:
                route.conn.deliver(self.binding.encode(packet))
            except (ConnectionError, ValueError):
                # A failed reader cannot change a writer's upload acknowledgement.
                route.conn.close()


class Subscription:
    """Bounded asynchronous iterator of record batches. Consume the queue from one task."""

    def __init__(
        self, source: str, key: str, unsubscribe: Callable[[str], Awaitable[None]], capacity: int
    ):
        self.source = source
        self.id = key
        self.dropped_batches = 0
        self._unsubscribe = unsubscribe
        self._batches = deque(maxlen=capacity)
        self._changed = asyncio.Event()
        self._closed = False

    def _deliver(self, source, records):
        require(source == self.source, "source_mismatch")
        if not self._closed:
            if len(self._batches) == self._batches.maxlen:
                self.dropped_batches += 1
            self._batches.append(records)
            self._changed.set()

    def _stop(self):
        self._closed = True
        self._batches.clear()
        self._changed.set()

    async def aclose(self):
        if not self._closed:
            self._stop()
            await self._unsubscribe(self.id)

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        await self.aclose()

    def __aiter__(self):
        return self

    async def __anext__(self):
        while not self._closed:
            if self._batches:
                return self._batches.popleft()
            self._changed.clear()
            await self._changed.wait()
        raise StopAsyncIteration
