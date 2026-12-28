"""Replanning tests in a small greenhouse, independent of all game packages."""

import sqlite3
from contextlib import closing
from itertools import repeat

import pytest
from star_agent import (
    Intention,
    Invocation,
    Observation,
    Opportunity,
    Proactive,
    Profile,
    SearchLimit,
    Step,
    Transition,
    shortest_plan,
)
from star_model import Echo, Model


def test_optimal_plan_with_cycles_and_a_dead_end():
    links = {
        "shed": [("well", 1), ("tap", 6), ("lock", 1)],
        "well": [("shed", 0), ("tap", 2)],
        "tap": [("bed", 3)],
    }

    def expand(state):
        return (Transition(target, target, cost) for target, cost in links.get(state, []))

    result = shortest_plan("shed", expand, lambda x: x == "bed")
    assert result.steps == ("well", "tap", "bed")
    assert result.cost == 6
    assert shortest_plan("shed", expand, lambda x: x == "glass") is None
    assert shortest_plan("tap", expand, lambda x: x == "tap").steps == ()
    with pytest.raises(SearchLimit):
        shortest_plan(1, lambda x: repeat(Transition(x, "loop", 0)), lambda _: False, budget=2)
    for invalid in (float("nan"), float("inf"), -1):
        with pytest.raises(ValueError):
            Transition("tank", "fill", invalid)


def test_profile_rejects_unknown_keys_and_incomplete_permissions(tmp_path):
    p = tmp_path / "plant.toml"
    p.write_text(
        'identity="gardener"\ndescription="Plants"\nallow=[["g","call","1"]]\n[values]\nwater=3'
    )
    loaded = Profile.load(p)
    assert loaded.allow == {("g", "call", "1")}
    j = tmp_path / "plant.json"
    j.write_text(loaded.model_dump_json())
    assert loaded == Profile.load(j)
    p.write_text(p.read_text().replace(',"1"', ""))
    with pytest.raises(ValueError):
        Profile.load(p)
    j.write_text('{"bad":1,' + j.read_text()[1:])
    with pytest.raises(ValueError):
        Profile.load(j)


class Site:
    def __init__(self):
        self.actions = []

    async def call(self, peer, name, revision, intent, params, *, action_id):
        self.actions.append(params["do"])
        return {"status": "completed", "data": {"text": "processed"}}


def view(options):
    return Observation(summary="Bed condition", needs={"plants": 1}, options=tuple(options))


def choice(name, gain, *, urgent=False, plan=None, params=None):
    return Opportunity(
        key=name,
        label=name,
        call=Invocation(peer="garden", name="act", params={"do": params or name}),
        gains={"plants": gain},
        urgent=urgent,
        intention=plan,
    )


async def test_resume_after_urgent_task_and_restart_uses_only_newly_observed_arguments(tmp_path):
    home = tmp_path / "garden.sqlite"
    profile = Profile(
        identity="worker",
        description="Keep the greenhouse alive.",
        allow=frozenset({("garden", "act", "1")}),
        values={"plants": 1},
    )
    site = Site()
    plan = Intention(
        key="water",
        label="Water the greenhouse",
        done=0,
        total=2,
        next_steps=(Step(key="tap", label="Turn on the tap"),),
    )
    with closing(sqlite3.connect(home)) as db:
        mind = Proactive(db, profile, Model(Echo()))
        first = await mind.turn(site, view([choice("walk", 1, plan=plan)]), ticket="a")
        assert first.intention == plan and site.actions == ["walk"]
        urgent = await mind.turn(
            site, view([choice("tap", 2), choice("alarm", 0.1, urgent=True)]), ticket="b"
        )
        assert urgent.source == "urgent" and urgent.key == "alarm"
    with closing(sqlite3.connect(home)) as db:
        mind = Proactive(db, profile, Model(Echo()))
        updated = plan.model_copy(update={"done": 1, "next_steps": ()})
        resume = await mind.turn(
            site,
            view([choice("tap", 1, plan=updated, params="tap-west"), choice("sweep", 1.2)]),
            ticket="c",
        )
        assert resume.alternatives[0].continuation and resume.intention.done == 1
        assert site.actions == ["walk", "alarm", "tap-west"]
        # The owner has withdrawn the permission to use the tap. Never run a forecast.
        assert await mind.turn(site, view([]), ticket="d") is None
        assert site.actions == ["walk", "alarm", "tap-west"]
