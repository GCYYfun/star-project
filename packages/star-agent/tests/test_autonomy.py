"""A greenhouse is an independent world, with no harbor or UI imports."""

import asyncio
import sqlite3

import pytest
from star_agent import Budget, Invocation, Observation, Opportunity, Proactive, Profile
from star_model import Choice, Echo, Model
from star_world_protocol import OutcomeUnknown


class Site:
    def __init__(self):
        self.calls = []
        self.reject = False
        self.lose = False

    async def call(self, peer, name, revision, intent, params, *, action_id):
        self.calls.append((peer, name, params, action_id))
        if self.lose:
            raise OutcomeUnknown(action_id)
        return {"status": "rejected" if self.reject else "completed", "data": {"text": "applied"}}


def profile(**options):
    return Profile(
        identity="gardener",
        description="Look after plants and people.",
        values={"water": 1, "warmth": 1},
        allow=frozenset([("garden", "adjust", "1")]),
        **options,
    )


def view(water=0.8, warmth=0.7):
    return Observation(
        summary="A cold or dry day",
        needs={"water": water, "warmth": warmth},
        options=tuple(
            Opportunity(
                key=k,
                label=label,
                gains={k: 1},
                call=Invocation(peer="garden", name="adjust", params={"operation": k}),
            )
            for k, label in [("water", "Water the plant"), ("warmth", "Open the skylight")]
        ),
    )


@pytest.fixture
def db(tmp_path):
    store = sqlite3.connect(tmp_path / "agent.sqlite")
    yield store
    store.close()


async def test_no_human_needed_and_world_feedback_changes_next_plan(db):
    worker = Proactive(db, profile(), Model(Echo()))
    site = Site()
    site.reject = True
    first = await worker.turn(site, view(), ticket="first")
    assert first.key == "water" and first.status == "rejected"
    site.reject = False
    second = await worker.turn(site, view(), ticket="second")
    assert second.key == "warmth" and second.status == "completed"
    other = Proactive(db, profile(), Model(Echo()))
    third = await other.turn(site, view(0.1, 0.98), ticket="third")
    assert third.goal == "warmth"
    assert [r.status for r in other.recent(3)] == ["completed", "completed", "rejected"]


async def test_decision_source_and_budget_survive_restart(db):
    class Picker:
        calls = 0

        async def decide(self, request):
            self.calls += 1
            return Choice(value="warmth", confidence=0.97)

    engine = Picker()
    policy = profile(budget=Budget(per_day=1, cooldown=0))
    site = Site()
    first = await Proactive(db, policy, Model(Echo(), engine)).turn(site, view(), ticket="a")
    second = await Proactive(db, policy, Model(Echo(), engine)).turn(site, view(), ticket="b")
    assert first.source == "model" and first.key == "warmth"
    assert second.source == "budget" and engine.calls == 1


async def test_interruption_reassesses_before_submitting(db):
    started = asyncio.Event()

    class Pause:
        async def decide(self, request):
            started.set()
            await asyncio.Event().wait()

    worker = Proactive(db, profile(), Model(Echo(), Pause()))
    site = Site()
    task = asyncio.create_task(worker.turn(site, view(), ticket="day"))
    await started.wait()
    worker.interrupt()
    assert await task is None
    assert not site.calls


async def test_unknown_reuses_receipt_id_and_original_content_only(db):
    site = Site()
    site.lose = True
    first = await Proactive(db, profile(), Model(Echo())).turn(site, view(), ticket="x")
    assert first.status == "unknown"
    site.lose = False
    agent = Proactive(db, profile(), Model(Echo()))
    second = await agent.turn(site, view(0.1, 0.9), ticket="y")
    assert second.status == "completed"
    assert site.calls[0] == site.calls[1]
    await agent.turn(site, view(), ticket="x")
    assert len(site.calls) == 2


async def test_deny_missing_authority_before_any_model_or_network_call(db):
    worker = Proactive(db, profile(), Model(Echo()))
    site = Site()
    forbidden = Opportunity(
        key="bad",
        label="outside",
        gains={"water": 10},
        call=Invocation(peer="other", name="adjust", params={}),
    )
    seen = Observation(summary="untrusted", needs={"water": 1}, options=(forbidden,))
    assert await worker.turn(site, seen, ticket="blocked") is None
    assert not site.calls


async def test_an_expired_receipt_does_not_replay_or_block_the_next_turn(db):
    site = Site()
    site.lose = True
    now = 1000
    worker = Proactive(db, profile(replay_window=30), Model(Echo()), clock=lambda: now)
    assert (await worker.turn(site, view(), ticket="old")).status == "unknown"
    now += 31
    site.lose = False
    assert (await worker.turn(site, view(), ticket="wake")).status == "expired"
    assert len(site.calls) == 1
    assert (await worker.turn(site, view(), ticket="new")).status == "completed"
    assert site.calls[-1][-1] == "new"
