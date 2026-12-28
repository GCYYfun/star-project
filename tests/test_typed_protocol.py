"""Use the same public extension over both network bindings, with no harbor dependencies."""

import asyncio
import sqlite3
from contextlib import closing

import pytest
from star_world_protocol import (
    ActionError,
    Client,
    Invalid,
    Operation,
    Payload,
    Receipt,
    Topic,
    version,
    websocket,
)

from examples.station import INSPECT, READINGS, Inspect, Reading, inspect, network


@pytest.mark.parametrize("binding", ["ws", "quic", "pb1"])
async def test_typed_action_and_event_cross_the_wire(binding, tmp_path):
    received = asyncio.Queue()
    async with (
        asyncio.timeout(8),
        network(binding, tmp_path) as connect,
        connect("station", tools=[INSPECT.bind(inspect)], events=[READINGS.emits()]) as station,
        connect(
            "visitor", events=[READINGS.accepts(lambda p, body: received.put_nowait((p, body)))]
        ) as visitor,
    ):
        catalog = await visitor.list_capabilities("station")
        assert catalog == {"tools": [INSPECT.spec()], "events": [READINGS.spec("emits")]}
        call = await INSPECT.start(visitor, "station", Inspect(point="bay"), intent="inspect")
        outcomes = [item async for item in call]
        assert [item["status"] for item in outcomes] == ["accepted", "running", "completed"]
        result = INSPECT.decode(await call.result())
        assert result == Reading(point="bay", level=68)
        await READINGS.emit(station, "visitor", result, refs=[call.action_id])
        packet, data = await received.get()
        assert data == result
        assert packet.sender == "station"
        assert packet.content["refs"] == [call.action_id]
        unrelated = Topic("another", "1", "other topic", Reading)
        with pytest.raises(Invalid, match="wrong_event"):
            unrelated.decode(packet)
        with pytest.raises(ActionError, match="Unknown station") as error:
            await INSPECT.invoke(
                visitor, "station", Inspect(point="mountain"), intent="inspect", action_id="missing"
            )
        assert error.value.status == "rejected"
        assert error.value.action_id == "missing"
        with pytest.raises(Invalid, match="wrong_payload_type"):
            await INSPECT.invoke(visitor, "station", result, intent="inspect")


def test_versioning_default_binding_and_contract_invariants():
    assert Client is websocket.Client
    assert version("weather.alert.v42") == ("weather.alert", "42")
    for name in ("weather", "weather.v", "alert.v0", "a b.v4"):
        with pytest.raises(ValueError):
            version(name)
    with pytest.raises(TypeError, match="synchronous"):
        INSPECT.bind(inspect, atomic=True)
    with pytest.raises(Invalid, match="typed_payload_mismatch"):
        INSPECT.decode({"status": "completed", "data": {"level": "oops"}})


class Count(Payload):
    kind = "count.v1"
    delta: int


@pytest.mark.parametrize("binding", ["ws", "quic", "pb1"])
async def test_typed_atomic_replay_and_failed_serialization_rollback(binding, tmp_path):
    operation = Operation.of(Count, Receipt, "Adjust the total")
    with closing(sqlite3.connect(":memory:")) as db:
        db.execute("CREATE TABLE effects(delta INTEGER)")

        def adjust(_ctx, request: Count):
            db.execute("INSERT INTO effects VALUES(?)", (request.delta,))
            if request.delta == 0:
                return Reading(point="bay", level=0)
            return Receipt(text="ok")

        async with (
            asyncio.timeout(8),
            network(binding, tmp_path) as connect,
            connect("station", tools=[operation.bind(adjust, atomic=True)], db=db),
            connect("visitor") as visitor,
        ):
            for _ in range(2):
                done = await operation.invoke(
                    visitor, "station", Count(delta=4), intent="add", action_id="one"
                )
                assert done.text == "ok"
            with pytest.raises(ActionError) as exc:
                await operation.invoke(visitor, "station", Count(delta=0), intent="add")
            assert exc.value.status == "failed"
            assert db.execute("SELECT * FROM effects").fetchall() == [(4,)]
