import asyncio

import pytest
from pydantic import BaseModel
from star_agent import SQLiteJournal
from star_agent.mailbox import Agent, Send
from star_model import Echo, Model, Request
from star_world_protocol import Envelope, Payload


class Counter(BaseModel):
    count: int = 0


class Count(Payload):
    kind = "counter.count.v1"
    value: str


async def increment(state, event, model):
    state.count += 1
    text = await model.generate(Request.prompt(str(state.count)))
    return [Send(event.sender, Count(value=text))]


async def test_reuse_state_and_effect_ids_after_restart(tmp_path):
    path = tmp_path / "memory.db"
    original = Envelope.create("u", "a", Count(value="start"))
    with Agent("a", Counter(), increment, Model(Echo()), journal=SQLiteJournal(path)) as a:
        result = await a.decide(original)
        assert result[0].decode(Count).value == "1"
    with Agent("a", Counter(), increment, Model(Echo()), journal=SQLiteJournal(path)) as restarted:
        assert await restarted.decide(original) == result
        assert restarted.state.count == 1
    with Agent("b", Counter(), increment, Model(Echo()), journal=SQLiteJournal(path)) as b:
        assert b.state.count == 0
        with pytest.raises(ValueError):
            await b.decide(original)


async def test_failed_decision_cannot_mutate_memory():
    async def fail(state, event, model):
        state.count += 1
        raise RuntimeError

    with Agent("a", Counter(), fail, Model(Echo())) as agent:
        with pytest.raises(RuntimeError):
            await agent.decide(Envelope.create("u", "a", Count(value="start")))
        assert agent.state.count == 0


async def test_concurrent_events_are_serialized():
    async def slow(state, event, model):
        await asyncio.sleep(0)
        return await increment(state, event, model)

    with Agent("a", Counter(), slow, Model(Echo())) as agent:
        events = [Envelope.create("u", "a", Count(value="start")) for _ in range(5)]
        await asyncio.gather(*(agent.decide(item) for item in events))
        assert agent.state.count == 5
