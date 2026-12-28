"""Telemetry is an independent connection with independent source/read authority."""

import asyncio

import pytest
from star_world_protocol import DeliveryError, RemoteError
from star_world_protocol.quic import (
    Collector,
    ObservationGrant,
    Observer,
    ServerTLS,
    Target,
    local_certificate,
)


def subscriptions_at_detach(collector: Collector, reader: str) -> asyncio.Future[frozenset[str]]:
    # The local iterator can finish before QUIC delivers the disconnect to the
    # collector. Snapshot the server's subscriptions at its own binding change.
    detached = asyncio.get_running_loop().create_future()

    def presence(identity: str, online: bool) -> None:
        if identity == reader and not online:
            detached.set_result(frozenset(collector.subscriptions.targets))

    collector.router.presence = presence
    return detached


@pytest.mark.parametrize("encoding", ["json1", "pb1"])
async def test_two_connections_scoped_data_and_idempotent_upload(tmp_path, encoding):
    cert, key = local_certificate(tmp_path)
    collector = Collector(
        [
            ObservationGrant("keeper", "upload", write=frozenset(["watch-1"])),
            ObservationGrant("human", "read", read=frozenset(["watch-1"])),
        ],
        limit=2,
        encoding=encoding,
    )
    async with asyncio.timeout(7), collector.listen("127.0.0.1", 0, ServerTLS(cert, key)) as port:
        target = Target("127.0.0.1", port, cert)
        with pytest.raises(DeliveryError):
            async with Observer(target, encoding=encoding, identity="human", token="upload"):
                pytest.fail("wrong identity")
        detached = subscriptions_at_detach(collector, "human")
        async with (
            Observer(target, encoding=encoding, identity="keeper", token="upload") as a,
            Observer(target, encoding=encoding, identity="human", token="read") as b,
        ):
            unknown = b"\xff" if encoding == "pb1" else {}
            for family in ("observe", "debug"):
                with pytest.raises(RemoteError, match="unsupported_operation"):
                    await b.channel.request("collector", family, "future", unknown)
            sample = {"time_unix_ms": 10, "kind": "log", "data": {"text": "refuel"}}
            with pytest.raises(RemoteError, match="forbidden"):
                await a.subscribe("watch-1")
            with pytest.raises(RemoteError, match="forbidden"):
                await b.subscribe("private")
            sub = await b.subscribe("watch-1", capacity=1)
            with pytest.raises(RemoteError, match="unknown_subscription"):
                await a.channel.request(
                    "collector", "observe", "records.unsubscribe", {"subscription_id": sub.id}
                )
            for _ in range(2):
                assert await a.upload_confirmed("watch-1", [sample], request_id="once") == 1
            assert await anext(sub) == [sample]
            assert sub.dropped_batches == 0
            assert await b.query("watch-1") == [sample]
            with pytest.raises(RemoteError, match="request_conflict"):
                await a.upload_confirmed("watch-1", [sample, sample], request_id="once")
            with pytest.raises(RemoteError, match="forbidden"):
                await a.query("watch-1")
            with pytest.raises(RemoteError, match="forbidden"):
                await b.upload_confirmed("watch-1", [sample])
            with pytest.raises(RemoteError, match="forbidden"):
                await b.query("another-instance")
            await a.upload("watch-1", [{**sample, "data": {"text": "notice"}}])
            while len(await b.query("watch-1")) < 2:  # noqa: ASYNC110 - independent QUIC observations
                await asyncio.sleep(0.01)
            await a.upload_confirmed("watch-1", [{**sample, "data": {"text": "done"}}])
            assert [r["data"]["text"] for r in await b.query("watch-1")] == ["notice", "done"]
            while sub.dropped_batches < 1:  # noqa: ASYNC110 - two independent streams
                await asyncio.sleep(0.01)
            assert (await anext(sub))[0]["data"]["text"] == "done"
            await sub.aclose()
            assert not collector.subscriptions.targets
            with pytest.raises(StopAsyncIteration):
                await anext(sub)
            abandoned = await b.subscribe("watch-1")
            assert abandoned.id != sub.id
            assert abandoned.id in collector.subscriptions.targets
            waiting = asyncio.create_task(anext(abandoned))
        with pytest.raises(StopAsyncIteration):
            await waiting
        assert not await detached
        assert not collector.subscriptions.targets


@pytest.mark.parametrize("encoding", ["json1", "pb1"])
async def test_disconnect_removes_only_the_departing_readers_subscription(tmp_path, encoding):
    cert, key = local_certificate(tmp_path)
    sources = frozenset(["watch-1"])
    collector = Collector(
        [
            ObservationGrant("station", "publish", read=sources, write=sources),
            ObservationGrant("viewer", "read", read=sources),
        ],
        encoding=encoding,
    )
    detached = subscriptions_at_detach(collector, "viewer")
    async with asyncio.timeout(7), collector.listen("127.0.0.1", 0, ServerTLS(cert, key)) as port:
        target = Target("127.0.0.1", port, cert)
        async with Observer(
            target, encoding=encoding, identity="station", token="publish"
        ) as owner:
            active = await owner.subscribe("watch-1")
            async with Observer(
                target, encoding=encoding, identity="viewer", token="read"
            ) as guest:
                old = await guest.subscribe("watch-1")
                assert set(collector.subscriptions.targets) == {active.id, old.id}
            assert await detached == {active.id}
            sample = {"time_unix_ms": 11, "kind": "log", "data": {"text": "next"}}
            await owner.upload_confirmed("watch-1", [sample])
            assert await anext(active) == [sample]
            await active.aclose()
            assert not collector.subscriptions.targets
