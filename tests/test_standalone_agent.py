"""A remote station, a sensor and a persistent agent. No harbor, browser or shared DB."""

import asyncio
import sqlite3
from contextlib import closing

import pytest
from star_agent import Agent, Invocation, Observation, Opportunity, Profile, Sample, Wake
from star_model import Echo, Model

from examples.station import INSPECT, inspect, network


def profile():
    return Profile(
        identity="visitor",
        description="Measure the bay.",
        values={"sample": 1.5},
        allow=frozenset([("station", "station.inspect", "2")]),
    )


def sample(point="bay", after=60):
    return Sample(
        Observation(
            summary="Next sampling position",
            needs={"sample": 1},
            options=(
                Opportunity(
                    key="measure",
                    label="measure water",
                    gains={"sample": 1},
                    call=Invocation(
                        peer="station",
                        name="station.inspect",
                        revision="2",
                        params={"point": point},
                    ),
                ),
            ),
        ),
        after=after,
    )


@pytest.mark.parametrize("binding", ["ws", "quic"])
async def test_agent_wakes_without_player_and_interrupts_inflight_perception(tmp_path, binding):
    started = asyncio.Event()
    release = asyncio.Event()
    feedback = asyncio.Queue()
    observations = []

    async def sensor(peer, signal):
        assert not db.in_transaction
        observations.append(signal.cause)
        if signal.cause == "clock":
            started.set()
            await release.wait()
            return sample("stale")
        return sample()

    def reflect(turn):
        assert db.in_transaction
        feedback.put_nowait(turn)

    with closing(sqlite3.connect(tmp_path / "agent.sqlite")) as db:
        agent = Agent(db, profile(), Model(Echo()), sensor, reflect=reflect)
        async with (
            asyncio.timeout(6),
            network(binding, tmp_path) as connect,
            connect("station", tools=[INSPECT.bind(inspect)]),
            asyncio.TaskGroup() as workers,
        ):
            async with connect("visitor") as peer:
                task = workers.create_task(agent.run(peer))
                await started.wait()
                for _ in range(2):
                    agent.wake("alarm-1", Wake(cause="alarm"))
                release.set()
                result = await feedback.get()
                assert observations == ["clock", "alarm"]
                assert result.status == "completed"
                assert result.call.params == {"point": "bay"}
                assert len(agent.recent()) == 1
            await task
        restored = Agent(db, profile(), Model(Echo()), sensor)
        assert restored.recent() == [result]


async def test_feedback_rolls_back_without_repeating_the_tool(tmp_path):
    class Peer:
        identity = "visitor"
        submitted = 0

        async def call(self, *args, **kwargs):
            self.submitted += 1
            return {"status": "completed", "data": {"text": "ack"}}

        async def wait_closed(self):
            await done.wait()

    done = asyncio.Event()
    peer = Peer()
    attempts = []
    with closing(sqlite3.connect(tmp_path / "actor.sqlite")) as db:
        db.execute("CREATE TABLE facts(ticket TEXT UNIQUE)")

        async def sense(*args):
            return sample()

        def reflect(turn):
            attempts.append(turn.ticket)
            db.execute("INSERT INTO facts VALUES(?)", (turn.ticket,))
            if len(attempts) == 1:
                raise RuntimeError("injected failure during feedback")
            done.set()

        async with asyncio.timeout(4):
            await Agent(db, profile(), Model(Echo()), sense, reflect=reflect).run(peer)
        assert peer.submitted == 1 and attempts == [attempts[0]] * 2
        assert db.execute("SELECT ticket FROM facts").fetchall() == [(attempts[0],)]
