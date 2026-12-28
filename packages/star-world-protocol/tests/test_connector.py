"""Failure boundaries are independent of the selected wire binding."""

import asyncio
import ssl
from contextlib import asynccontextmanager

import pytest
from star_world_protocol import (
    Backoff,
    Client,
    Connector,
    DeliveryError,
    Invalid,
    OutcomeUnknown,
)

BRIEF = Backoff(initial=0.001, maximum=0.004, retries=2)


def unused(identity="scout"):
    # No actual socket needed. Exercise Interaction's queues and close signals.
    return Client("ws://127.0.0.1", identity=identity, token="temporary")


@pytest.mark.parametrize(
    "options",
    [
        {"initial": 0},
        {"maximum": float("nan")},
        {"maximum": 0.1},
        {"stable_after": float("inf")},
        {"retries": -1},
        {"retries": 1.5},
    ],
)
def test_invalid_policy(options):
    with pytest.raises(ValueError):
        Backoff(**options)


@pytest.mark.parametrize(
    "failure",
    [
        DeliveryError("unauthorized"),
        ssl.SSLCertVerificationError("wrong name"),
        Invalid("invalid_protocol"),
    ],
)
async def test_rejected_handshake_is_terminal(failure):
    attempts = 0

    @asynccontextmanager
    async def connect():
        nonlocal attempts
        attempts += 1
        raise failure
        yield

    with pytest.raises(type(failure)):
        await Connector(connect, backoff=BRIEF).run(lambda _: pytest.fail("no service"))
    assert attempts == 1


async def test_transport_failures_consume_budget():
    attempts = 0

    @asynccontextmanager
    async def connect():
        nonlocal attempts
        attempts += 1
        if attempts == 1:
            raise TimeoutError
        peer = unused()
        peer.disconnected()
        yield peer

    async def serve(peer):
        await peer.wait_closed()

    with pytest.raises(ConnectionError, match="closed"):
        await Connector(connect, backoff=BRIEF).run(serve)
    assert attempts == 3


@pytest.mark.parametrize("failure", [TimeoutError(), OutcomeUnknown("job"), ValueError("bad")])
async def test_handler_failure_does_not_restart_work(failure):
    attempts = 0

    @asynccontextmanager
    async def connect():
        nonlocal attempts
        attempts += 1
        yield unused()

    async def fail(peer):
        peer.disconnected()
        raise failure

    with pytest.raises(type(failure)) as exc:
        await Connector(connect, backoff=BRIEF).run(fail)
    assert attempts == 1 and exc.value is failure


async def test_cancel_waits_for_cleanup_and_rejects_concurrent_start():
    history = []
    ready = asyncio.Event()

    @asynccontextmanager
    async def connect():
        try:
            yield unused()
        finally:
            history.append("close")

    async def serve(peer):
        try:
            ready.set()
            await peer.next_event()
        finally:
            await asyncio.sleep(0)
            history.append("stopped")

    runner = Connector(connect, backoff=BRIEF)
    async with asyncio.timeout(5):
        task = asyncio.create_task(runner.run(serve))
        await ready.wait()
        with pytest.raises(RuntimeError, match="already running"):
            await runner.run(serve)
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
    assert history == ["stopped", "close"]


async def test_waiting_event_lost_then_reconnected_as_wrong_identity():
    identities = iter(["first", "second"])
    started = []

    @asynccontextmanager
    async def connect():
        yield unused(next(identities))

    async def serve(peer):
        started.append(peer.identity)
        peer.disconnected()
        await peer.next_event()

    with pytest.raises(ValueError, match="identity"):
        await Connector(connect, backoff=BRIEF).run(serve)
    assert started == ["first"]
