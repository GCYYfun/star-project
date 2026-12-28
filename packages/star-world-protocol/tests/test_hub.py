import asyncio

import pytest
from pydantic import ValidationError
from star_world_protocol import Envelope, Payload
from star_world_protocol.mailbox import Hub, RouteError


class Reading(Payload):
    kind = "station.reading.v1"
    temperature: int


def test_typed_contract():
    event = Envelope.create("a", "b", Reading(temperature=20))
    assert Envelope.model_validate_json(event.model_dump_json()).decode(Reading).temperature == 20
    with pytest.raises(ValidationError):
        Reading(temperature="20")
    with pytest.raises(ValueError):
        event.model_copy(update={"kind": "test.other.v1"}).decode(Reading)


async def test_inbox_survives_restart_and_is_idempotent(tmp_path):
    path = tmp_path / "hub.db"
    event = Envelope.create("a", "b", Reading(temperature=20))
    with Hub(path) as first:
        first.submit(event)
        first.submit(event)
        assert await first.next("b") == event
    with Hub(path) as second:
        assert await second.next("b") == event
        with pytest.raises(RouteError):
            second.confirm("other", event.sender, event.id)
        second.confirm("b", event.sender, event.id)
        second.submit(event)
        with pytest.raises(TimeoutError):
            await asyncio.wait_for(second.next("b"), 0.01)
        with pytest.raises(RouteError):
            second.submit(event.model_copy(update={"to": "c"}))


async def test_blocked_receiver_wakes_and_capacity_is_per_recipient():
    with Hub(limit=1) as hub:
        waiting = asyncio.create_task(hub.next("b"))
        await asyncio.sleep(0)
        event = Envelope.create("a", "b", Reading(temperature=5))
        hub.submit(event)
        assert await asyncio.wait_for(waiting, 1) == event
        with pytest.raises(RouteError):
            hub.submit(Envelope.create("a", "b", Reading(temperature=6)))
        hub.submit(Envelope.create("a", "c", Reading(temperature=7)))
