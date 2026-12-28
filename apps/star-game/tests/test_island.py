"""Game rules operate on a deterministic clock, without a renderer or model."""

import sqlite3
from contextlib import closing

import pytest
from star_game import Island, Use, Walk


@pytest.fixture
def world():
    with closing(sqlite3.connect(":memory:")) as db:
        place = Island(db)
        with db:
            place.join("one", "玩家", "human", 0)
            place.join("two", "同伴", "agent", 0)
        yield place


def go(world, actor, target, at):
    route = world.walk(actor, Walk(target=target), at)
    return route.end + 1


def act(world, actor, site, verb, at):
    at = go(world, actor, site, at)
    change = world.use(actor, Use(site=site, verb=verb), at)
    return at + 1, change


def test_no_teleport_and_no_resource_double_spend(world):
    end = go(world, "one", "pine", 0)
    assert end > 300
    with pytest.raises(ValueError, match="走近"):
        world.use("one", Use(site="pine", verb="gather"), 1)
    e = go(world, "two", "pine", 0)
    at = max(end, e)
    world.use("one", Use(site="pine", verb="gather"), at)
    with pytest.raises(ValueError, match="恢复"):
        world.use("two", Use(site="pine", verb="gather"), at)
    assert world.sense("one", at).items.wood == 2
    assert world.sense("two", at).items.wood == 0
    world.use("two", Use(site="pine", verb="gather"), at + 60000)
    assert world.sense("two", at + 60000).items.wood == 2


def test_cooperative_bridge_changes_walkable_land_and_discovery(world):
    with pytest.raises(ValueError):
        go(world, "one", "ruin", 0)
    t, _ = act(world, "one", "bridge", "plan", 0)
    t, _ = act(world, "one", "pine", "gather", t)
    t, _ = act(world, "one", "cedar", "gather", t)
    t, _ = act(world, "two", "quarry", "gather", t)
    t, a = act(world, "one", "bridge", "build", t)
    assert not a.completed
    with pytest.raises(ValueError):
        go(world, "two", "ruin", t)
    t, b = act(world, "two", "bridge", "build", t)
    assert b.completed
    assert world.sense("one", t).items.wood == world.sense("two", t).items.stone == 0
    t, c = act(world, "one", "ruin", "inspect", t)
    assert "潮汐" in c.text and "ruin" in world.sense("one", t).found
    assert "ruin" not in world.sense("two", t).found
    with pytest.raises(ValueError):
        world.use("one", Use(site="ruin", verb="inspect"), t)
    assert world.sense("one", t).items.crystal == 1


def test_energy_limits_and_camp_recovery(world):
    t = 0
    for _ in range(4):
        t, _ = act(world, "one", "pine", "gather", t + 60000)
        t, _ = act(world, "one", "quarry", "gather", t + 60000)
    t = go(world, "one", "berries", t)
    with pytest.raises(ValueError, match="体力"):
        world.use("one", Use(site="berries", verb="gather"), t)
    t, _ = act(world, "one", "camp", "rest", t)
    assert world.sense("one", t).energy > 0


def test_movement_replans_from_server_position_and_avoids_obstacles(world):
    path = world.walk("one", Walk(target="tower"), 1)
    now = (path.end - 1) // 2
    pos = world.position("one", now)
    assert pos != path.points[0] and pos != path.points[-1]
    new = world.walk("one", Walk(x=8, z=4), now)
    assert new.points[0] == pos
    with pytest.raises(ValueError):
        world.walk("one", Walk(x=200, z=300), now)
    with pytest.raises(ValueError):
        world.walk("one", Walk(x=0, z=0, target="camp"), now)


def test_keyboard_input_has_a_deadman_timeout_and_stops_at_trunks(world):
    from star_game.island.routes import clear
    from star_game.island.terrain import TREES

    t = 0
    route = world.walk("one", Walk(heading={"x": 0, "z": -1}), t)
    assert 340 <= route.end <= 351
    assert world.position("one", 8000) == route.points[-1]
    for _ in range(6):
        route = world.walk("one", Walk(heading={"x": 0, "z": -1}), route.end)
    assert route.points[-1].z >= 4
    assert clear(route.points[0], route.points[-1], False)
    with pytest.raises(ValueError):
        world.walk("one", Walk(x=TREES[0].x, z=TREES[0].z), 8000)
    with pytest.raises(ValueError):
        Walk(heading={"x": 1, "z": 0}, target="pine")


def test_all_landmarks_can_be_reached_without_crossing_solids(world):
    from itertools import pairwise

    from star_game import SITES
    from star_game.island.routes import clear

    t = 0
    for site in SITES.values():
        if site.north:
            continue
        path = world.walk("one", Walk(target=site.id), t)
        assert site.nearby(path.points[-1])
        assert all(clear(a, b, False) for a, b in pairwise(path.points))
        t = path.end


def test_public_stores_spend_only_available_items_once(world):
    t, _ = act(world, "one", "pine", "gather", 0)
    t, change = act(world, "one", "camp", "supply", t)
    assert change.contribution.wood == 2
    assert world.scene({"one"}, t).stores.wood == 2
    assert world.provision(100000).wood == 2
    assert world.provision(100001).empty
    assert world.sense("one", 100002).items.wood == 0


def test_newcomers_leave_room_for_one_another_and_saved_positions_survive(world):
    from itertools import combinations

    active = {"one", "spectator"}
    for actor in ("three", "four", "five", "six", "seven"):
        active.add(actor)
        world.join(actor, "旅人", "human", 1, online=active)
    occupants = world.scene(active, 1).actors
    assert len(occupants) == 6 and not any(a.id == "spectator" for a in occupants)
    for a, b in combinations(occupants, 2):
        assert a.route.points[-1].distance(b.route.points[-1]) >= 1.15

    for actor in sorted(active - {"spectator"}):
        world.walk(actor, Walk(target="tower"), 1, online=active)
    visitors = world.scene(active, 1).actors
    for a, b in combinations(visitors, 2):
        assert a.route.points[-1].distance(b.route.points[-1]) >= 1.15
    before = world.position("three", 30000)
    world.join("three", "改名", "human", 30000, online=active)
    assert world.position("three", 30001) == before


def test_an_offline_avatar_does_not_reserve_a_destination(world):
    empty = world.walk("one", Walk(target="tower"), 1).points[-1]
    target = world.walk("two", Walk(target="tower"), 1, online={"two"}).points[-1]
    assert target == empty
