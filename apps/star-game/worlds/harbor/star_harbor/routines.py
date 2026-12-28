"""Choices that affect the resident's own survival, supplies and exploration."""

from collections.abc import Iterable, Iterator

from star_agent import Intention, Invocation, Opportunity, Turn

from .cast import KEEPER, WORLD
from .planning import Logistics, Stop
from .situation import EXPLORE, REST, ROAM, WORK, Situation


def _visit(
    state: Situation,
    stop: Stop,
    goal: str,
    gain: float,
    *,
    urgent: bool = False,
    intention: Intention | None = None,
    travel: float | None = None,
) -> Opportunity:
    site = stop.site
    close = site.nearby(state.here)
    step = stop.step(close)
    if intention is None:
        finish = stop.step(True)
        intention = Intention(
            key=finish.key,
            label=finish.label,
            done=0,
            total=1,
            next_steps=() if close else (finish,),
        )
    distance = state.here.distance(site.point) if travel is None else travel
    if close:
        call = Invocation(peer=WORLD, name="world.use", params={"site": site.id, "verb": stop.verb})
    else:
        call = Invocation(peer=WORLD, name="world.walk", params={"target": site.id})
    return Opportunity(
        key=step.key,
        label=step.label,
        intention=intention,
        gains={goal: gain + (0.5 if close else 0)},
        cost=min(1.5, distance * 0.026) if not close else 0,
        urgent=urgent,
        call=call,
    )


def recover(state: Situation) -> Iterator[Opportunity]:
    if state.view.pack.energy > 3:
        return
    urgent = state.view.pack.energy <= 1
    if state.view.pack.items.berries and state.nearest.nearby(state.here):
        yield _visit(state, Stop(state.nearest, "eat", "吃一份野莓"), REST, 1.4, urgent=urgent)
    yield _visit(state, Stop(state.sites["camp"], "rest", "歇脚"), REST, 1, urgent=urgent)
    if state.view.scene.projects["shelter"].completed:
        yield _visit(state, Stop(state.sites["shelter"], "rest", "休息"), REST, 1, urgent=urgent)


def logistics(state: Situation, goal: str) -> Iterator[Opportunity]:
    routes = Logistics(state.view, state.here, state.project if goal == WORK else None)
    items = state.view.pack.items
    for trip in routes.trips():
        start = trip.start
        if start.verb == "build":
            gain = 2 if routes.need.portion(items) == routes.need else 1.3
        elif start.verb == "supply":
            gain = 1.65
        elif start.verb == "inspect":
            gain = 2
        else:
            material = start.site.material
            deficit = routes.need.amount(material) - items.amount(material)
            gain = 1 + min(deficit, 4) * 0.08
        yield _visit(state, start, goal, gain, intention=trip.intention, travel=trip.distance)


def patrols(state: Situation, history: Iterable[Turn]) -> dict[str, float]:
    """Prefer unattended posts, without reserving them or exposing private plans."""
    visits = {}
    for turn in history:
        if turn.goal == ROAM and turn.status == "completed":
            visits.setdefault(turn.key, round(turn.time * 1000))
    occupied = [
        resident.route.points[-1]
        for resident in state.view.scene.actors
        if resident.role == "agent" and resident.id != state.actor.id
    ]
    home = "tower" if state.actor.id == KEEPER else "marker"
    scores = {}
    for site in state.sites.values():
        if site.id not in state.view.pack.found or site.nearby(state.here):
            continue
        if any(site.nearby(point) for point in occupied):
            continue
        last = visits.get("patrol_" + site.id)
        elapsed = state.view.scene.now - last if last is not None else 360_000
        recent = min(1, max(0, 1 - elapsed / 360_000))
        distance = min(1, state.here.distance(site.point) / 40)
        scores[site.id] = 1.4 + 0.3 * (site.id == home) - 0.9 * recent - 0.25 * distance
    return scores


def explore(state: Situation, history: Iterable[Turn]) -> Iterator[Opportunity]:
    posts = patrols(state, history) if state.patrol_pressure > 0 and not state.project else {}
    for site in state.sites.values():
        if not site.discovery or not state.accessible(site):
            continue
        if site.id not in state.view.pack.found:
            if site.id == "ruin" and state.project and state.project.remaining.crystal:
                continue
            yield _visit(state, Stop(site, "inspect", "查找线索"), EXPLORE, 1.45)
        elif site.id in posts:
            yield Opportunity(
                key="patrol_" + site.id,
                label=f"前往{site.name}巡视",
                gains={ROAM: posts[site.id]},
                call=Invocation(peer=WORLD, name="world.walk", params={"target": site.id}),
            )
