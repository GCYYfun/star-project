"""Bounded public request replay. Business actions have a separate Executor."""

import asyncio
from collections import OrderedDict
from collections.abc import Awaitable, Callable
from hashlib import sha256

from ..interaction.codec import Invalid, Packet, dumps, loads
from . import messages
from .encoding import Binding

type Key = tuple[str, str, str]


def identify(request: Packet) -> tuple[Key, bytes]:
    key = request.sender, request.recipient, request.content["request_id"]
    args = request.content["input"]
    if isinstance(args, bytes):
        prefix = dumps([request.family, request.content["method"]]).encode()
        payload = b"opaque:" + prefix + args
    else:
        payload = dumps([request.family, request.content], canonical=True).encode()
    return key, sha256(payload).digest()


def failure(exc: Invalid) -> dict:
    code = "resource_limit" if str(exc) == "message_too_large" else str(exc)
    return {"error": messages.problem(code)}


class Replies:
    def __init__(self, binding: Binding, entries=128, budget=8 * 1024 * 1024):
        self.binding = binding
        self._replies: OrderedDict[Key, tuple[bytes, bytes]] = OrderedDict()
        self._active: dict[Key, tuple[bytes, asyncio.Future[bytes]]] = {}
        self.entries = entries
        self.budget = budget
        self.used = 0

    def _previous(self, key: Key, signature: bytes) -> dict | None:
        if key in self._replies:
            previous, answer = self._replies[key]
            if previous == signature:
                return loads(answer)
            return {"error": messages.problem("request_conflict")}
        if key in self._active and self._active[key][0] != signature:
            return {"error": messages.problem("request_conflict")}
        return None

    def _store(self, request: Packet, key: Key, signature: bytes, result: dict) -> bytes:
        try:
            raw = dumps(result).encode()
            self.binding.encode(messages.answer(request, **result), request=request)
        except Invalid as exc:
            raw = dumps(failure(exc)).encode()
        self._replies[key] = (signature, raw)
        self.used += len(raw)
        while self.used > self.budget or len(self._replies) > self.entries:
            _, (_, old) = self._replies.popitem(last=False)
            self.used -= len(old)
        return raw

    def handle(self, request: Packet, perform: Callable[[], dict]) -> Packet:
        key, signature = identify(request)
        if previous := self._previous(key, signature):
            return messages.answer(request, **previous)
        if key in self._active:
            return messages.answer(request, error=messages.problem("busy"))
        try:
            result = perform()
        except Invalid as exc:
            result = failure(exc)
        raw = self._store(request, key, signature, result)
        return messages.answer(request, **loads(raw))

    async def relay(self, request: Packet, perform: Callable[[], Awaitable[dict]]) -> Packet:
        """Share one downstream request. Cancelling a waiter must not cancel its owner."""
        key, signature = identify(request)
        if previous := self._previous(key, signature):
            return messages.answer(request, **previous)
        if active := self._active.get(key):
            raw = await asyncio.shield(active[1])
            return messages.answer(request, **loads(raw))
        if len(self._active) >= min(self.entries, 32):
            return messages.answer(request, error=messages.problem("busy"))
        future = asyncio.get_running_loop().create_future()
        self._active[key] = (signature, future)
        try:
            try:
                result = await perform()
            except Invalid as exc:
                result = failure(exc)
            raw = self._store(request, key, signature, result)
            future.set_result(raw)
            return messages.answer(request, **loads(raw))
        finally:
            if not future.done():
                future.set_result(dumps({"error": messages.problem("interrupted")}).encode())
            self._active.pop(key)
