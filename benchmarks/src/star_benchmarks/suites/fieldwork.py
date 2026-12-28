"""Run resident policies against the island's real rules on a virtual clock.

No network, model credentials, or changes to a player's save. This isolates
long-term policy behavior from transport, timers, and dialogue.
"""

import argparse
import asyncio
import sqlite3
from collections import Counter
from contextlib import closing
from dataclasses import dataclass

from star_agent import Proactive, Turn
from star_game import Island, Items, Reading, Use, Walk
from star_harbor.policy import (
    RESIDENTS,
    ROAM,
    WORLD,
    Duties,
    Initiative,
    Situation,
    character,
    observe,
)
from star_model import Echo, Model


@dataclass
class Visit:
    """One observation's local tool boundary. No access to another actor's pack."""

    island: Island
    actor: str
    at: int
    online: set[str]

    async def call(self, peer, name, revision, intent, params, *, action_id):
        if peer != WORLD or revision != "1":
            raise ValueError("unexpected target")
        with self.island.db:
            if name == "world.walk":
                route = self.island.walk(self.actor, Walk(**params), self.at, online=self.online)
                text = f"预计在 {route.end} ms 抵达"
            elif name == "world.use":
                text = self.island.use(self.actor, Use(**params), self.at).text
            else:
                raise ValueError(f"unexpected action {name}")
        return {"status": "completed", "data": {"text": text}}


class Fieldwork:
    """Concurrent residents perceive successive world snapshots in a fixed order."""

    def __init__(self, db: sqlite3.Connection, *, trace=False):
        self.db = db
        self.island = Island(db)
        self.trace = trace
        self.now = 0
        self.used = Items()
        self.agreements: dict[str, str] = {}
        self.stats = {actor: Counter() for actor in RESIDENTS}
        self.patrols = {actor: Counter() for actor in RESIDENTS}
        self.overlaps = 0
        self.restore()
        with db:
            for actor, resident in RESIDENTS.items():
                self.island.join(actor, resident.name, "agent", self.now, spawn=resident.spawn)

    def restore(self):
        self.residents = {
            actor: Proactive(
                self.db, character(actor), Model(Echo()), clock=lambda: self.now / 1000
            )
            for actor in RESIDENTS
        }

    def commission(self, site: str, *residents: str):
        """An actual player walks to a plot, opens it and leaves it to the named volunteers."""
        with self.db:
            self.island.join("visitor", "旅人", "human", self.now)
            self.now = self.island.walk("visitor", Walk(target=site), self.now).end
            self.island.use("visitor", Use(site=site, verb="plan"), self.now)
            self.agreements.update(dict.fromkeys(residents, site))

    async def observe(self, actor: str) -> Turn | None:
        facts = self.island.perceive(actor, set(self.residents), self.now)
        reading = Reading(**facts.model_dump(), lit=True, day=1 + self.now // 20000)
        site = self.agreements.get(actor)
        if site and reading.scene.projects[site].completed:
            del self.agreements[actor]
            site = None
        tasks = Duties(
            assignment=site, can_call=False, invitation=None, outing=None, initiative=Initiative()
        )
        seen = observe(Situation(reading, tasks), self.residents[actor].recent)
        return await self.residents[actor].turn(
            Visit(self.island, actor, self.now, set(self.residents)),
            seen,
            ticket=f"{actor}-{self.now}",
        )

    async def advance(self, seconds: int):
        end = self.now + seconds * 1000
        while self.now < end:
            with self.db:
                self.used = self.used.plus(self.island.provision(self.now))
            departures = set()
            for actor in self.residents:
                turn = await self.observe(actor)
                if turn:
                    verb = turn.call.params.get("verb", "walk")
                    self.stats[actor][verb] += 1
                    if turn.goal == ROAM:
                        target = turn.call.params["target"]
                        self.overlaps += int(target in departures)
                        departures.add(target)
                        self.patrols[actor][target] += 1
                    if self.trace:
                        print(
                            f"{self.now / 1000:7.1f}s", actor, turn.source, turn.label, turn.status
                        )
            self.now = min(end, self.now + 4000)


async def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--minutes", type=int, default=60)
    parser.add_argument("--trace", action="store_true")
    args = parser.parse_args()
    if args.minutes < 1:
        parser.error("minutes must be positive")
    with closing(sqlite3.connect(":memory:")) as db:
        work = Fieldwork(db, trace=args.trace)
        await work.advance(args.minutes * 60)
        for actor, stats in work.stats.items():
            pack = work.island.sense(actor, work.now)
            print(actor, dict(stats), "剩余体力", pack.energy, "发现", pack.found)
            print("巡查出发", dict(work.patrols[actor]))
        print("营地消耗", work.used.model_dump())
        print("同轮重复巡查", work.overlaps)


if __name__ == "__main__":
    asyncio.run(main())
