"""Keep one authenticated SWP service alive without replaying application actions."""

import asyncio
import math
import random
import ssl
from collections.abc import Callable, Coroutine
from contextlib import AbstractAsyncContextManager, AsyncExitStack
from dataclasses import dataclass
from typing import Any

from aiohttp import ClientConnectionError, ClientSSLError, ServerFingerprintMismatch

from .interaction.calls import DeliveryError, OutcomeUnknown, SessionClosed
from .interaction.peer import Interaction


@dataclass(frozen=True, slots=True)
class Backoff:
    """A failure budget for consecutive short-lived sessions. None allows indefinite retries."""

    initial: float = 0.2
    maximum: float = 5.0
    stable_after: float = 30.0
    retries: int | None = 6

    def __post_init__(self):
        if (
            not all(
                math.isfinite(n) and n > 0 for n in (self.initial, self.maximum, self.stable_after)
            )
            or self.initial > self.maximum
            or (self.retries is not None and (type(self.retries) is not int or self.retries < 0))
        ):
            raise ValueError("invalid reconnect policy")


type Handler[P] = Callable[[P], Coroutine[Any, Any, None]]


async def _serve[P: Interaction](peer: P, handle: Handler[P]) -> bool:
    """Return True on normal service completion. Join both tasks before leaving the session."""
    work = asyncio.create_task(handle(peer))
    lost = asyncio.create_task(peer.wait_closed())
    try:
        await asyncio.wait((work, lost), return_when=asyncio.FIRST_COMPLETED)
        disconnected = peer.closed
    finally:
        work.cancel()
        lost.cancel()
        await asyncio.gather(work, lost, return_exceptions=True)
    if not lost.cancelled():
        lost.result()
    if not (disconnected and work.cancelled()):
        # Propagate handler failures, including OutcomeUnknown. The caller, not
        # connection management, knows how to reconcile a pending write.
        try:
            work.result()
        except SessionClosed:
            if not disconnected:
                raise
    return not disconnected


class Connector[P: Interaction]:
    """Run a service on fresh sessions. The factory owns authentication and transport choice."""

    def __init__(
        self,
        factory: Callable[[], AbstractAsyncContextManager[P]],
        *,
        backoff: Backoff = Backoff(),
    ):
        self.factory = factory
        self.backoff = backoff
        self._running = False

    async def run(self, handle: Handler[P]) -> None:
        if self._running:
            raise RuntimeError("connector already running")
        self._running = True
        try:
            await self._run(handle)
        finally:
            self._running = False

    async def _run(self, handle: Handler[P]) -> None:
        policy = self.backoff
        clock = asyncio.get_running_loop().time
        identity = None
        failures = 0
        ceiling = policy.initial
        while True:
            async with AsyncExitStack() as scope:
                client = self.factory()
                try:
                    peer = await scope.enter_async_context(client)
                except (
                    DeliveryError,
                    OutcomeUnknown,
                    ClientSSLError,
                    ServerFingerprintMismatch,
                    ssl.SSLError,
                ):
                    raise
                except (
                    ClientConnectionError,
                    ConnectionError,
                    TimeoutError,
                    asyncio.IncompleteReadError,
                ) as exc:
                    cause = exc
                else:
                    if identity is not None and identity != peer.identity:
                        raise ValueError("connector identity changed")
                    identity = peer.identity
                    connected_at = clock()
                    if await _serve(peer, handle):
                        return
                    if clock() - connected_at >= policy.stable_after:
                        failures = 0
                        ceiling = policy.initial
                    cause = ConnectionError("SWP connection closed")
            if policy.retries is not None and failures >= policy.retries:
                raise cause
            failures += 1
            await asyncio.sleep(random.uniform(ceiling / 2, ceiling))
            ceiling = min(ceiling * 2, policy.maximum)
