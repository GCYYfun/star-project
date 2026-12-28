"""Common interaction state machines. Neither socket types nor deployment authority live here."""

import asyncio
import inspect
from abc import ABC, abstractmethod
from collections import OrderedDict
from contextlib import suppress
from copy import deepcopy
from hashlib import sha256

from .calls import ActionCall, DeliveryError, OutcomeUnknown, RemoteError, SessionClosed
from .capabilities import Catalog, RemoteCatalog, check
from .codec import (
    TEXT,
    Invalid,
    Packet,
    check_catalog,
    check_reply,
    dumps,
    require,
    type_reference,
    uid,
)
from .execution import Executor
from .watch import ChangeHandler, Watches


class Interaction(ABC):
    def __init__(
        self,
        *,
        identity,
        router="router",
        tools=(),
        events=(),
        timeout=8,
        db=None,
        executor: Executor | None = None,
        max_pending=64,
        max_handlers=16,
        _native=False,
    ):
        require(max_pending > 0 and max_handlers > 0 and timeout > 0, "invalid_limits")
        self.identity = identity
        self.router = router
        self.timeout = timeout
        self.executor = executor or Executor(Catalog(tools, events, native=_native), db)
        self.catalog = self.executor.catalog
        require(_native or not self.catalog.has_native, "incompatible_binding")
        self._known = RemoteCatalog(native=_native)
        self.watch_enabled = False
        self._watches = Watches(self)
        self._requests = {}
        self._calls = {}
        self._sent = OrderedDict()
        self._handlers = set()
        self._events = asyncio.Queue(max_pending)
        self._errors = asyncio.Queue(max_pending)
        self._seen = OrderedDict()
        self._limit = max_pending
        self._max_handlers = max_handlers
        self._closed = asyncio.Event()

    async def shutdown(self):
        self.disconnected()
        tasks = list(self._handlers)
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)

    @property
    def closed(self) -> bool:
        """Whether this authenticated session has ended."""
        return self._closed.is_set()

    async def wait_closed(self):
        await self._closed.wait()

    def packet(self, peer, family, verb, content):
        return Packet.create(self.identity, peer, family, verb, content)

    @abstractmethod
    async def send(self, p: Packet) -> None:
        """Encode and submit a single logical packet on this binding."""

    def _remember(self, p, fail):
        self._sent[p.id] = (p.recipient, fail)
        while len(self._sent) > 4 * self._limit:
            self._sent.popitem(last=False)

    def _report(self, err):
        if self._errors.full():
            self._errors.get_nowait()
        self._errors.put_nowait(err)

    async def _next(self, queue):
        if not queue.empty():
            return queue.get_nowait()
        closed = asyncio.create_task(self._closed.wait())
        waiting = asyncio.create_task(queue.get())
        try:
            await asyncio.wait((closed, waiting), return_when=asyncio.FIRST_COMPLETED)
            if waiting.done():
                return waiting.result()
            raise SessionClosed("Connection closed")
        finally:
            for task in (closed, waiting):
                task.cancel()
            await asyncio.gather(closed, waiting, return_exceptions=True)

    async def next_error(self):
        return await self._next(self._errors)

    async def next_event(self):
        return await self._next(self._events)

    def disconnected(self):
        self._closed.set()
        self._watches.clear()
        for _, fut in list(self._requests.values()):
            if not fut.done():
                fut.set_exception(OutcomeUnknown("Disconnected"))
        for call in list(self._calls.values()):
            call.finish(OutcomeUnknown(call.action_id))

    async def dispatch(self, p: Packet):
        require(p.recipient == self.identity, "recipient_mismatch")
        c = p.content
        if p.family == "system":
            require(p.verb in ("delivery_error", "route_error"), "unexpected_control")
            entry = self._sent.get(c["related_envelope_id"])
            if entry:
                target, fail = entry
                require(
                    p.sender == (self.router if p.verb == "route_error" else target),
                    "unexpected_diagnostic",
                )
                failure = OutcomeUnknown if c.get("delivery") == "unknown" else DeliveryError
                fail(failure(c["error"]["code"]))
            else:
                self._report(DeliveryError(c["error"]["code"]))
        elif p.family == "capability":
            if p.verb == "changed":
                require(self.watch_enabled, "unsupported_operation")
                self._watches.receive(p.sender, c)
            elif p.verb == "request":
                reply = self.packet(
                    p.sender,
                    "capability",
                    "response",
                    {"request_id": c["request_id"], **self._watches.answer(p.sender, c)},
                )
                try:
                    await self.send(reply)
                except Invalid:
                    await self.send(
                        self.packet(
                            p.sender,
                            "capability",
                            "response",
                            {
                                "request_id": c["request_id"],
                                "error": {
                                    "code": "resource_limit",
                                    "message": "Catalog exceeds frame size.",
                                },
                            },
                        )
                    )
            else:
                key = (p.sender, c["request_id"])
                if entry := self._requests.get(key):
                    (method, selection), fut = entry
                    if fut.done():
                        return
                    if "error" in c:
                        fut.set_exception(RemoteError(c["error"]["code"]))
                    else:
                        try:
                            check_reply(method, selection, c["output"])
                            if method in ("get", "list"):
                                self._known.learn(p.sender, selection, c["output"])
                            fut.set_result(c["output"])
                        except Invalid as e:
                            fut.set_exception(e)
        elif p.verb == "outcome":
            if call := self._calls.get((p.sender, c["refs"][0])):
                try:
                    call.accept(c)
                except Invalid as e:
                    call.finish(OutcomeUnknown(str(e)))
        elif len(self._handlers) >= self._max_handlers:
            await self._decline(p, "resource_limit")
        else:
            self._spawn(self._handle(p))

    def _spawn(self, work):
        task = asyncio.create_task(work)
        self._handlers.add(task)
        task.add_done_callback(self._handlers.discard)

    async def _decline(self, p, code):
        await self.send(
            self.packet(
                p.sender,
                "system",
                "delivery_error",
                {
                    "related_envelope_id": p.id,
                    "error": {"code": code, "message": "Envelope was declined."},
                },
            )
        )

    def _validate_outcome(self, action, item):
        # Validate the whole envelope while a durable effect is still reversible.
        self.packet(action.sender, "message", "outcome", item).encode()

    async def _send_outcome(self, action, item):
        await self.send(self.packet(action.sender, "message", "outcome", item))

    async def _handle(self, p):
        attempted = False
        try:
            if p.verb == "action":

                async def publish(item):
                    nonlocal attempted
                    attempted = True
                    await self._send_outcome(p, item)

                await self.executor.run(
                    p, publish, validate=lambda item: self._validate_outcome(p, item)
                )
            else:
                await self._event(p)
        except Exception as exc:
            code = str(exc) if isinstance(exc, Invalid) else "handler_error"
            self._report(Invalid(code))
            if attempted:
                # A failed write says nothing about delivery. Only replay the
                # stored outcome, never turn a committed action into a decline.
                return
            with suppress(ConnectionError, TimeoutError, Invalid):
                await self._decline(p, code)

    async def _event(self, p):
        c = p.content
        name, revision = c["name"], c["revision"]
        entry = self.catalog.binding("event", name, revision, "accepts")
        check(c["data"], entry.spec.get("schema", TEXT))
        remote = await self.discover(p.sender, "event", name, revision, "emits")
        require(
            type_reference(entry.spec.get("schema")) == type_reference(remote.get("schema")),
            "representation_mismatch",
        )
        check(c["data"], remote.get("schema", TEXT))
        key = p.sender, c["event_id"]
        raw = sha256(dumps(c, canonical=True).encode()).digest()
        if key in self._seen:
            require(self._seen[key] == raw, "event_conflict")
            return
        if not entry.handle:
            require(not self._events.full(), "resource_limit")
            self._events.put_nowait(p)
        self._seen[key] = raw
        while len(self._seen) > 256:
            self._seen.popitem(last=False)
        if entry.handle:
            result = entry.handle(p)
            if inspect.isawaitable(result):
                await result

    async def watch_capabilities(self, peer: str, on_change: ChangeHandler | None = None) -> dict:
        """Get a snapshot and follow this peer. Callback receives peer, view, delta (None on resync)."""
        return await self._watches.open(peer, on_change)

    def watched_capabilities(self, peer: str) -> dict | None:
        """Copy the current visible catalog, or None while missing or resynchronizing."""
        obs = self._watches.observed.get(peer)
        return deepcopy(obs.view) if obs else None

    async def unwatch_capabilities(self, peer: str) -> None:
        """Stop following this peer without cancelling its opposite observation."""
        await self._watches.cancel(peer)

    async def publish_capabilities(self, *peers: str) -> dict[str, dict]:
        """Refilter for the selected observers (default all). Return only sent differences."""
        return await self._watches.publish(peers)

    async def _query(self, peer, selection):
        return await self._capability_request(peer, "get" if selection else "list", selection)

    async def _capability_request(self, peer, method, selection):
        require(len(self._requests) < self._limit, "resource_limit")
        key = uid()
        p = self.packet(
            peer,
            "capability",
            "request",
            {"request_id": key, "method": method, "input": selection},
        )
        fut = asyncio.get_running_loop().create_future()
        self._requests[(peer, key)] = ((method, selection), fut)
        self._remember(p, lambda error: None if fut.done() else fut.set_exception(error))
        try:
            async with asyncio.timeout(self.timeout):
                await self.send(p)
                return await fut
        finally:
            self._requests.pop((peer, key), None)
            self._sent.pop(p.id, None)

    async def list_capabilities(self, peer):
        return await self._query(peer, {})

    def remember_capabilities(self, peer: str, additions: dict) -> None:
        """Pin contracts from an authenticated provider after application-level verification.

        The cache holds schemas only. The application owns visibility and revocation.
        """
        check_catalog(additions, native=self._known.native)
        self._known.learn(peer, {}, additions)

    async def get_capability(self, peer, kind, name, revision, *, direction=None):
        selector = {"kind": kind, "name": name, "revision": revision}
        if direction is not None:
            selector["direction"] = direction
        return (await self._query(peer, selector))["contract"]

    async def discover(self, peer, kind, name, revision, direction=None):
        return self._known.find(peer, kind, name, revision, direction) or await self.get_capability(
            peer, kind, name, revision, direction=direction
        )

    async def start_action(self, peer, name, revision, intent, params, *, action_id=None):
        spec = await self.discover(peer, "tool", name, revision)
        check(params, spec["input_schema"])
        key = uid() if action_id is None else action_id
        p = self.packet(
            peer,
            "message",
            "action",
            {
                "action_id": key,
                "name": name,
                "revision": revision,
                "intent": intent,
                "params": params,
            },
        )
        require(len(self._calls) < self._limit and (peer, key) not in self._calls, "busy")

        def forget():
            self._calls.pop((peer, key), None)
            self._sent.pop(p.id, None)
            timer.cancel()

        call = ActionCall(key, spec, self.timeout, forget)
        timer = asyncio.get_running_loop().call_later(
            self.timeout, call.finish, OutcomeUnknown(key)
        )
        self._calls[(peer, key)] = call
        self._remember(p, call.finish)
        try:
            await self.send(p)
            return call
        except BaseException:
            forget()
            raise

    async def call(self, *args, **kwargs):
        return await (await self.start_action(*args, **kwargs)).result()

    async def emit_event(self, peer, name, revision, data, *, refs=None, event_id=None):
        own = self.catalog.binding("event", name, revision, "emits")
        check(data, own.spec.get("schema", TEXT))
        remote = await self.discover(peer, "event", name, revision, "accepts")
        require(
            type_reference(own.spec.get("schema")) == type_reference(remote.get("schema")),
            "representation_mismatch",
        )
        check(data, remote.get("schema", TEXT))
        c = {
            "name": name,
            "revision": revision,
            "event_id": uid() if event_id is None else event_id,
            "data": data,
        }
        if refs is not None:
            c["refs"] = refs
        p = self.packet(peer, "message", "event", c)
        self._remember(p, self._report)
        await self.send(p)
        return p
