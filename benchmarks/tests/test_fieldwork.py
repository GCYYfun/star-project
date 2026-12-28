"""Long stretches without input, accelerated without replacing any domain rules."""

import sqlite3
from contextlib import closing

from star_benchmarks.suites.fieldwork import Fieldwork
from star_game import Items


async def test_supplies_and_rest_without_a_player():
    with closing(sqlite3.connect(":memory:")) as db:
        work = Fieldwork(db)
        await work.advance(600)
        assert work.used.wood >= 8 and work.used.stone >= 4 and work.used.berries >= 8
        for actor, stats in work.stats.items():
            assert stats["gather"] and stats["supply"] and stats["rest"] + stats["eat"]
            assert not stats["build"]
            assert set(work.island.sense(actor, work.now).found) == {"mill", "marker", "tower"}
        assert work.overlaps == 0
        for visits in work.patrols.values():
            assert set(visits) == {"tower", "mill", "marker"}
        scene = work.island.scene(set(work.residents), work.now)
        assert all(not project.planned for project in scene.projects.values())
        assert all(actor.role == "agent" for actor in scene.actors)


async def test_persistent_policy_survives_material_competition_and_restarts():
    with closing(sqlite3.connect(":memory:")) as db:
        work = Fieldwork(db)
        await work.advance(540)
        for site in ("bridge", "shelter", "beacon"):
            work.commission(site, *work.residents)
            await work.advance(12)
            recent = {a: m.recent(5) for a, m in work.residents.items()}
            work.restore()
            assert recent == {a: m.recent(5) for a, m in work.residents.items()}
            await work.advance(116)
            assert work.island.project(site).completed
        # Each resident can collect one crystal. Exactly one must be spent.
        assert work.island.project("beacon").paid == Items(wood=2, stone=2, crystal=1)
        assert sum(work.island.sense(a, work.now).items.crystal for a in work.residents) == 1
        done = {a: s["build"] for a, s in work.stats.items()}
        await work.advance(3600)
        for a, mind in work.residents.items():
            assert 0 < done[a] == work.stats[a]["build"]
            assert sum(work.stats[a].values()) > 256
            assert len(mind.recent(256)) == 256
            assert mind.calls_today == 0
            assert all(t.status == "completed" for t in mind.recent(256))
            assert (
                db.execute("SELECT count(*) FROM agent_turns WHERE actor=?", (a,)).fetchone()[0]
                == 256
            )


async def test_peer_destination_changes_optional_patrol_and_memory_survives_restart():
    from star_game import SITES, Reading, Route
    from star_harbor.duties import Duties
    from star_harbor.proposals import Initiative
    from star_harbor.routines import patrols
    from star_harbor.situation import Situation

    with closing(sqlite3.connect(":memory:")) as db:
        work = Fieldwork(db)
        await work.advance(600)
        scene = work.island.perceive("keeper", {"keeper", "ferryman"}, work.now)
        view = Reading(**scene.model_dump(), lit=True, day=32)
        actor, peer = sorted(view.scene.actors, key=lambda actor: actor.id, reverse=True)
        assert actor.id == "keeper"

        def scores(target):
            points = [SITES["camp"].point, SITES[target].point]
            travel = Route(start=work.now, end=work.now + 6000, points=points)
            home = Route.idle(work.now - 90000, SITES["camp"].point)
            view.scene.actors[:] = [
                actor.model_copy(update={"route": home}),
                peer.model_copy(update={"route": travel}),
            ]
            idle = Duties(
                assignment=None,
                can_call=False,
                invitation=None,
                outing=None,
                initiative=Initiative(),
            )
            return patrols(Situation(view, idle), work.residents["keeper"].recent(64))

        before = scores("tower")
        assert set(before) == {"marker", "mill"}
        assert set(scores("mill")) == {"marker", "tower"}
        work.restore()
        assert scores("tower") == before
        assert len(set(before.values())) == 2
