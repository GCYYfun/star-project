"""The island alone decides who arrived and who earned a discovery."""

import sqlite3
from contextlib import closing

import pytest
from star_game import Island, Use, Walk, journey


@pytest.fixture
def trips():
    with closing(sqlite3.connect(":memory:")) as db:
        world = Island(db)
        with db:
            world.join("one", "南风", "human", 0)
            world.join("two", "北风", "human", 0)
            world.join("guide", "向导", "agent", 0)
        yield journey.Outings(db, world)


def choose(trips, key, site="mill", at=100):
    return trips.decide("one", "guide", journey.ChooseRoute(journey=key, site=site), at)


def test_reservation_has_an_owner_and_a_version(trips):
    first = trips.invite("one", "guide", 1)
    assert trips.brief("guide", {"one"}, 1).sites == ["tower", "mill", "marker"]
    assert trips.assignment("guide") == ("one", first)
    with pytest.raises(ValueError):
        trips.invite("two", "guide", 1)
    with pytest.raises(ValueError):
        trips.withdraw("two", "guide", first.id)
    with pytest.raises(ValueError):
        choose(trips, first.id, "ruin")
    assert choose(trips, first.id, None) == "declined"
    second = trips.invite("one", "guide", 101)
    with pytest.raises(ValueError):
        choose(trips, first.id, at=102)
    assert choose(trips, second.id, at=second.deadline) == "expired"
    assert not trips.current("one")
    third = trips.invite("one", "guide", 300000)
    choose(trips, third.id, at=300001)
    assert trips.meet("one", "guide", third.id, 420001, present=False) == "expired"
    assert not trips.island.sense("guide", 420001).found


@pytest.mark.parametrize("leave", [False, True])
def test_guide_waits_for_one_minute_or_reports_remotely_on_exit(trips, leave):
    world = trips.island
    key = trips.invite("one", "guide", 1).id
    choose(trips, key)
    with pytest.raises(ValueError, match="抵达"):
        trips.meet("one", "guide", key, 120, present=False)
    at = world.walk("guide", Walk(target="mill"), 122).end
    assert not trips.meet("one", "guide", key, at, present=True)
    assert trips.current("one").stage == "waiting"
    assert not trips.meet("one", "guide", key, at + 59999, present=True)
    end = at + 60000 if not leave else at + 59999
    assert trips.meet("one", "guide", key, end, present=not leave) == "remote"
    assert "mill" in world.sense("guide", end).found
    assert not world.sense("one", end).found
    assert not trips.assignment("guide")


def test_personal_visit_can_precede_the_guide(trips):
    world = trips.island
    key = trips.invite("one", "guide", 1).id
    choose(trips, key)
    at = world.walk("one", Walk(target="mill"), 120).end
    world.use("one", Use(site="mill", verb="inspect"), at)
    at = world.walk("one", Walk(target="tower"), at).end
    at = world.walk("guide", Walk(target="mill"), at).end
    assert not trips.meet("one", "guide", key, at, present=True)
    assert not trips.brief("guide", {"one"}, at).joined
    at = world.walk("one", Walk(target="mill"), at).end
    assert trips.brief("guide", {"one"}, at).joined
    assert trips.meet("one", "guide", key, at, present=True) == "together"
    assert "mill" not in trips.sites("one", at)
    with pytest.raises(ValueError):
        trips.meet("one", "guide", key, at, present=True)


@pytest.mark.parametrize("late", [False, True])
def test_arrival_before_check_in_has_a_durable_witness_only_when_both_are_present(trips, late):
    world = trips.island
    key = trips.invite("one", "guide", 1).id
    choose(trips, key)
    online = {"one", "guide"}
    guide = world.walk("guide", Walk(target="mill"), 120, online=online)
    player = world.walk("one", Walk(target="mill"), 120, online=online)
    assert guide.points[-1].distance(player.points[-1]) > 1.0
    at = player.end if late else max(guide.end, player.end)
    if late:
        assert not journey.SITES["mill"].nearby(guide.position(at))
    world.use("one", Use(site="mill", verb="inspect"), at)
    trips.witness("one", "mill", at)
    assert "mill" not in world.sense("guide", at).found

    # The human disconnects and the process is restarted before the guide
    # observes its own arrival. The private record must outlive both.
    restored = journey.Outings(trips.db, world)
    status = restored.meet("one", "guide", key, guide.end + 1000, present=False)
    assert status == ("remote" if late else "together")
    assert "mill" in world.sense("guide", guide.end + 1000).found
