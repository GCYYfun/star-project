"""Outcome ordering, terminal states and unresolved calls."""

import asyncio

from .capabilities import check_outcome
from .codec import TERMINAL, dumps, require


class SessionClosed(ConnectionError):
    """The session ended while waiting for events, with no action involved."""


class DeliveryError(ConnectionError):
    """The router or destination confirmed that the envelope was not handled."""


class OutcomeUnknown(ConnectionError):
    """No terminal result was observed. Do not silently issue a new action id."""


class RemoteError(Exception):
    pass


class ActionCall:
    def __init__(self, action_id, spec, timeout, forget):
        self.action_id = action_id
        self.spec = spec
        self.timeout = timeout
        self._forget = forget
        self._items = asyncio.Queue(33)
        self._history = []
        self._pending = {}
        self._ids = set()
        self._final = None
        self._done = asyncio.Event()

    def accept(self, item):
        # Python considers True == 1. Canonical JSON preserves the type distinction
        # when comparing a replay with pending or already delivered data.
        signature = dumps(item, canonical=True)
        index = item["sequence"]
        if index < len(self._history):
            require(signature == self._history[index], "outcome_conflict")
            return
        require(not self._done.is_set(), "terminal_conflict")
        require(index < 32, "sequence_error")
        if index in self._pending:
            require(self._pending[index][0] == signature, "outcome_conflict")
            return
        require(item["outcome_id"] not in self._ids, "outcome_conflict")
        check_outcome(item, self.spec)
        self._ids.add(item["outcome_id"])
        self._pending[index] = (signature, item)
        # Different QUIC streams can arrive out of order. A terminal does not
        # release a waiter until every preceding update has been verified.
        while len(self._history) in self._pending:
            key, value = self._pending.pop(len(self._history))
            terminal = value["status"] in TERMINAL
            require(not (terminal and self._pending), "terminal_conflict")
            self._history.append(key)
            self._items.put_nowait(value)
            if terminal:
                self.finish(value)
                return

    def finish(self, value):
        if self._done.is_set():
            return
        self._final = value
        self._done.set()
        self._items.put_nowait(None)
        self._forget()

    async def result(self, *, wait=None):
        try:
            async with asyncio.timeout(self.timeout if wait is None else wait):
                await self._done.wait()
        except TimeoutError:
            self.finish(OutcomeUnknown(self.action_id))
        if isinstance(self._final, Exception):
            raise self._final
        return self._final

    async def next_outcome(self, *, wait=None):
        if self._done.is_set() and self._items.empty():
            await self.result()
            raise StopAsyncIteration
        try:
            async with asyncio.timeout(self.timeout if wait is None else wait):
                item = await self._items.get()
        except TimeoutError:
            self.finish(OutcomeUnknown(self.action_id))
            raise OutcomeUnknown(self.action_id) from None
        if item is None:
            await self.result()
            raise StopAsyncIteration
        return item

    def __aiter__(self):
        return self

    async def __anext__(self):
        return await self.next_outcome()
