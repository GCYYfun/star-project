"""Estimate feasible trips from an SWP observation. Never mutate the observed world."""

from dataclasses import dataclass

from star_agent import Intention, Step, Transition, shortest_plan
from star_game import CAMP_LIMIT, Items, Point, Project, Reading, Site, Work, describe


def units(items: Items) -> int:
    return sum(items.model_dump().values())


@dataclass(frozen=True, slots=True)
class Stop:
    site: Site
    verb: str
    purpose: str

    def step(self, nearby: bool) -> Step:
        if nearby:
            return Step(
                key=f"do_{self.verb}_{self.site.id}", label=f"{self.site.name} · {self.purpose}"
            )
        return Step(
            key=f"go_{self.verb}_{self.site.id}", label=f"前往{self.site.name}{self.purpose}"
        )


@dataclass(frozen=True, slots=True)
class Load:
    at: str
    inventory: Items
    energy: int
    visited: frozenset[str]
    delivered: bool = False


@dataclass(frozen=True, slots=True)
class Trip:
    start: Stop
    intention: Intention
    distance: float


class Logistics:
    """Plan a delivery, allowing a partial load when stock or energy runs low.

    Every edge previews a public game rule against an immutable copy. Future
    respawns and unobserved inventories never contribute to the forecast.
    """

    def __init__(self, view: Reading, here: Point, project: Project | None):
        self.view = view
        self.here = here
        scene = view.scene
        self.sites = {s.id: s for s in scene.sites}
        self.project = project
        self.destination = self.sites[project.site if project else "camp"]
        self.need = project.remaining if project else CAMP_LIMIT.less(scene.stores)
        self.total = units(project.need if project else CAMP_LIMIT)
        self.sources = [
            s for s in self.sites.values() if s.material and scene.ready.get(s.id, 0) <= scene.now
        ]
        if (
            self.need.crystal
            and scene.projects["bridge"].completed
            and "ruin" not in view.pack.found
        ):
            self.sources.append(self.sites["ruin"])
        self.initial = Load("", view.pack.items, view.pack.energy, frozenset())

    def _distance(self, load: Load, site: Site):
        start = self.sites[load.at].point if load.at else self.here
        return max(0, start.distance(site.point) - site.radius - 1.9)

    def _collect(self, load: Load):
        # Reserve one unit of energy for the final build and one for emergencies.
        if load.energy <= (2 if self.project else 1):
            return
        pack = self.view.pack.model_copy(update={"items": load.inventory, "energy": load.energy})
        for site in self.sources:
            if site.id in load.visited:
                continue
            material = site.material or "crystal"
            if self.need.amount(material) <= load.inventory.amount(material):
                continue
            verb = "gather" if site.material else "inspect"
            purpose = "采集物资" if site.material else "寻找晶石"
            world = self.view.scene
            preview = Work(pack, world.stores, None, world.ready.get(site.id, 0))
            after, _ = preview.apply(site, verb, world.now)
            state = Load(site.id, after.pack.items, after.pack.energy, load.visited | {site.id})
            yield Transition(state, Stop(site, verb, purpose), 1 + self._distance(load, site))

    def _deliver(self, load: Load):
        share = self.need.portion(load.inventory)
        if share.empty:
            return
        site = self.destination
        verb = "build" if self.project else "supply"
        purpose = ("交付" if self.project else "送去") + describe(share)
        # Prefer a fuller load when already making a construction trip.
        missing = units(self.need) - units(share)
        cost = 1 + self._distance(load, site) + (18 * missing if self.project else 0)
        yield Transition(
            Load(site.id, Items(), load.energy, load.visited, True), Stop(site, verb, purpose), cost
        )

    def _next(self, load: Load):
        yield from self._deliver(load)
        if self.project and len(load.visited) < 3:
            yield from self._collect(load)

    def trips(self):
        if self.need.empty or self.initial.energy <= 1:
            return
        for first in (*self._collect(self.initial), *self._deliver(self.initial)):
            path = shortest_plan(first.state, self._next, lambda state: state.delivered)
            if path is None:
                continue
            start = first.step
            future = [] if start.site.nearby(self.here) else [start.step(True)]
            distance = self._distance(self.initial, start.site)
            previous = start.site
            for stop in path.steps:
                distance += previous.point.distance(stop.site.point)
                future.extend((stop.step(False), stop.step(True)))
                previous = stop.site
            target = self.destination
            plan = Intention(
                key=f"deliver_{target.id}",
                label=f"修建{target.name}" if self.project else "补充营地储备",
                done=self.total - units(self.need),
                total=self.total,
                next_steps=tuple(future),
            )
            yield Trip(start, plan, distance)
