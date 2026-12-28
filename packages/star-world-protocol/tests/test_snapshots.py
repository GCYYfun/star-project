"""Runtime snapshot is a read with a fresh, instance-bound downstream request."""

import asyncio

import pytest
from jsonschema import Draft202012Validator
from star_world_protocol import Invalid, RemoteError, quic, wire_schema
from star_world_protocol.quic import messages
from star_world_protocol.quic.encoding import Binding
from star_world_protocol.quic.requests import Replies
from star_world_protocol.quic.snapshots import RuntimeViews, read_output

INSTANCE = "ranger.1"
SOURCES = frozenset({INSTANCE})


def test_instance_cannot_have_different_log_and_state_owners():
    a = quic.ObservationGrant("a", "key", write=SOURCES)
    b = quic.ObservationGrant("b", "token", runtimes=SOURCES)
    for order in [[a, b], [b, a]]:
        with pytest.raises(Invalid, match="ambiguous_authority"):
            quic.Collector(order)


@pytest.mark.parametrize("encoding", list(quic.Encoding))
async def test_snapshot_reads_live_runtime_and_enforces_method_scope(tmp_path, encoding):
    cert, key = quic.local_certificate(tmp_path)
    grants = [
        quic.ObservationGrant("ranger", "private", write=SOURCES, runtimes=SOURCES),
        quic.ObservationGrant("viewer", "read", snapshots=SOURCES),
        quic.ObservationGrant("logs", "logs", read=SOURCES),
    ]
    collector = quic.Collector(grants, encoding=encoding)
    requests = []

    received, detached = asyncio.Event(), asyncio.Event()
    deliver, detach = collector.deliver, collector.detach

    def on_notice(route, packet, raw):
        deliver(route, packet, raw)
        received.set()

    def on_close(conn):
        detach(conn)
        if received.is_set() and not collector.last_state(INSTANCE):
            detached.set()

    collector.deliver = on_notice
    collector.detach = on_close

    def current():
        requests.append(1)
        return f"observed-{len(requests)}"

    async with (
        asyncio.timeout(12),
        collector.listen("127.0.0.1", 0, quic.ServerTLS(cert, key)) as port,
    ):
        target = quic.Target("127.0.0.1", port, cert)

        def open_peer(grant, **kwargs):
            return quic.Observer(
                target, identity=grant.identity, token=grant.token, encoding=encoding, **kwargs
            )

        async with open_peer(grants[1]) as viewer, open_peer(grants[2]) as logs:
            with pytest.raises(RemoteError, match="runtime_unavailable"):
                await viewer.snapshot(INSTANCE)
            async with open_peer(grants[0], runtimes={INSTANCE: current}) as monitor:
                await monitor.state(INSTANCE, "yesterday")
                await received.wait()
                assert collector.last_state(INSTANCE) == "yesterday"
                with pytest.raises(RemoteError, match="forbidden"):
                    await logs.snapshot(INSTANCE)
                with pytest.raises(RemoteError, match="forbidden"):
                    await viewer.query(INSTANCE)
                with pytest.raises(RemoteError, match="forbidden"):
                    await viewer.snapshot("not-allowed")
                assert not requests
                a, b = await asyncio.gather(
                    viewer.snapshot(INSTANCE, request_id="one"),
                    viewer.snapshot(INSTANCE, request_id="one"),
                )
                assert a == b == "observed-1"
                assert await viewer.snapshot(INSTANCE, request_id="one") == a
                with pytest.raises(RemoteError, match="request_conflict"):
                    await viewer.snapshot("other", request_id="one")
                assert await viewer.snapshot(INSTANCE) == "observed-2"
                assert collector.last_state(INSTANCE) == "yesterday"
            await detached.wait()
            assert collector.last_state(INSTANCE) is None
            # Connections with no registered handler cannot supply even a cached notice.
            async with open_peer(grants[0]):
                with pytest.raises(RemoteError, match="snapshot_unavailable"):
                    await viewer.snapshot(INSTANCE)
            assert len(requests) == 2


@pytest.mark.parametrize("encoding", list(quic.Encoding))
def test_reverse_requests_check_the_collector_instance_and_return_type(encoding):
    binding = Binding(encoding, observation=True)
    views = RuntimeViews(binding, {INSTANCE: lambda: "open", "bad": lambda: ""})
    schema = Draft202012Validator(wire_schema(quic.OBSERVABILITY))
    for target in (INSTANCE, "bad", "unknown"):
        request = messages.query(
            "collector", "ranger", "observe", "runtime.snapshot", {"target_instance": target}
        )
        with pytest.raises(Invalid, match="sender_mismatch"):
            views.answer(request, "stranger", "ranger")
        reply = binding.decode(views.answer(request, "collector", "ranger"), request=request)
        messages.pair(request, reply)
        schema.validate(request.fields())
        schema.validate(reply.fields())
        if target == INSTANCE:
            assert read_output(reply.content["output"], INSTANCE) == "open"
            with pytest.raises(Invalid, match="instance_mismatch"):
                read_output(reply.content["output"], "unknown")
        else:
            assert "error" in reply.content


async def test_downstream_cancellation_is_scoped_to_the_original_waiters():
    cache = Replies(Binding(observation=True))
    request = messages.query("a", "b", "observe", "runtime.snapshot", {"target_instance": "x"})
    started, finish = asyncio.Event(), asyncio.Event()

    async def pending():
        started.set()
        await finish.wait()
        return {"output": {"target_instance": "x", "state": "ok"}}

    task = asyncio.create_task(cache.relay(request, pending))
    await started.wait()
    follower = asyncio.create_task(cache.relay(request, pending))
    await asyncio.sleep(0)
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    assert (await follower).content["error"]["code"] == "interrupted"
    finish.set()
    assert (await cache.relay(request, pending)).content["output"]["state"] == "ok"
