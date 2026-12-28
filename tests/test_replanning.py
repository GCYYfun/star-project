"""The resident can only budget visible materials and real energy."""

from contextlib import closing

from star_game import SITES, Backpack, Items, Project, Reading, now_ms
from star_harbor.planning import Logistics
from star_harbor.society import Society
from star_model import Echo, Model


def make_view(tmp_path):
    with closing(Society(tmp_path, Model(Echo()), 0, 10)) as society:
        view = society.port.island.perceive("keeper", {"keeper"}, now_ms())
        return Reading(**view.model_dump(), lit=True, day=1)


def test_new_route_after_someone_else_has_delivered_wood(tmp_path):
    view = make_view(tmp_path)
    project = Project(site="bridge", need=Items(wood=4, stone=2), planned=True)
    here = SITES["camp"].point
    options = list(Logistics(view, here, project).trips())
    assert {trip.start.site.id for trip in options} == {"rocks", "quarry", "cedar", "pine"}
    plan = next(t.intention for t in options if t.start.site.id == "pine")
    assert plan.done == 0 and plan.total == 6
    keys = [step.key for step in plan.next_steps]
    assert keys[0] == "do_gather_pine" and keys[-1] == "do_build_bridge"
    assert "do_gather_cedar" in keys
    assert {"do_gather_quarry", "do_gather_rocks"}.intersection(keys)

    changed = project.model_copy(update={"paid": Items(wood=4)})
    view.scene.ready["quarry"] = view.scene.now + 2000
    revised = list(Logistics(view, here, changed).trips())
    assert len(revised) == 1 and revised[0].start.site.id == "rocks"
    assert revised[0].intention.done == 4
    assert view.pack == Backpack() and project.paid.empty
    finished = changed.model_copy(update={"paid": project.need})
    assert list(Logistics(view, here, finished).trips()) == []


def test_energy_and_north_access_limit_candidate_steps(tmp_path):
    view = make_view(tmp_path)
    project = Project(site="beacon", need=Items(crystal=1), planned=True)
    here = SITES["camp"].point
    assert not list(Logistics(view, here, project).trips())
    bridge = view.scene.projects["bridge"]
    view.scene.projects["bridge"] = bridge.model_copy(update={"planned": True, "paid": bridge.need})
    (trip,) = Logistics(view, here, project).trips()
    assert trip.start.site.id == "ruin" and trip.intention.next_steps[-1].key == "do_build_beacon"
    low = view.model_copy(update={"pack": Backpack(energy=1)})
    assert not list(Logistics(low, here, project).trips())
    ready = view.model_copy(
        update={"pack": Backpack(energy=2, items=Items(crystal=1), found=["ruin"])}
    )
    (direct,) = Logistics(ready, here, project).trips()
    assert direct.start.verb == "build" and direct.start.site.id == "beacon"
