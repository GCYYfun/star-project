"""Rendezvous state and admission, independent of messaging or agent implementations."""

import sqlite3
from typing import Literal
from uuid import uuid4

from pydantic import Field
from star_world_protocol import Payload

from .entities import Identifier, Record, Use
from .terrain import SITES
from .world import Island


class Invite(Payload):
    kind = "resident.explore.v1"


class Withdraw(Payload):
    kind = "resident.withdraw.v1"
    journey: Identifier


class ReadJourney(Payload):
    kind = "link.journey.v1"


class ChooseRoute(Payload):
    kind = "outing.choose.v1"
    journey: Identifier
    site: Identifier | None


class CheckIn(Payload):
    kind = "outing.arrive.v1"
    journey: Identifier


class Journey(Record):
    id: Identifier
    guide: Identifier
    stage: Literal["invited", "travelling", "waiting"]
    site: Identifier | None = None
    destination: str | None = None
    deadline: int = Field(ge=0)


class RouteView(Record):
    journey: Journey | None


class Brief(Record):
    journey: Journey
    sites: list[str]
    remote: bool
    joined: bool


type End = Literal["together", "remote", "declined", "expired"]


class Outings:
    """At most one current outing per guide and traveller. Time and presence are injected."""

    def __init__(self, db: sqlite3.Connection, island: Island):
        self.db = db
        self.island = island
        db.execute("""CREATE TABLE IF NOT EXISTS outings(
              owner TEXT PRIMARY KEY, guide TEXT UNIQUE NOT NULL,
              journey TEXT NOT NULL, witnessed_at INTEGER)""")
        columns = {row[1] for row in db.execute("PRAGMA table_info(outings)")}
        if "witnessed_at" not in columns:
            db.execute("ALTER TABLE outings ADD COLUMN witnessed_at INTEGER")

    def current(self, owner: str) -> Journey | None:
        row = self.db.execute("SELECT journey FROM outings WHERE owner=?", (owner,)).fetchone()
        return Journey.model_validate_json(row[0]) if row else None

    def assignment(self, guide: str) -> tuple[str, Journey] | None:
        row = self.db.execute(
            "SELECT owner,journey FROM outings WHERE guide=?", (guide,)
        ).fetchone()
        return (row[0], Journey.model_validate_json(row[1])) if row else None

    def sites(self, owner: str, at: int) -> list[str]:
        found = self.island.sense(owner, at).found
        bridge = self.island.project("bridge").completed
        return [
            key
            for key, site in SITES.items()
            if site.discovery and key not in found and (bridge or not site.north)
        ]

    def invite(self, owner: str, guide: str, at: int):
        if self.current(owner) or self.assignment(guide):
            raise ValueError("已有探险正在进行，稍后再试吧。")
        if not self.sites(owner, at):
            raise ValueError("暂时没有新的线索。北岸的遗迹需要先修好栈桥。")
        journey = Journey(id=uuid4().hex, guide=guide, stage="invited", deadline=at + 120_000)
        self.db.execute(
            "INSERT INTO outings(owner,guide,journey) VALUES (?,?,?)",
            (owner, guide, journey.model_dump_json()),
        )
        return journey

    def withdraw(self, owner: str, guide: str, key: str):
        active = self.current(owner)
        if not active or active.guide != guide or active.id != key:
            raise ValueError("这次探险已经结束。")
        self.db.execute("DELETE FROM outings WHERE owner=?", (owner,))

    def _advance(self, owner: str, journey: Journey):
        self.db.execute(
            "UPDATE outings SET journey=? WHERE owner=?", (journey.model_dump_json(), owner)
        )

    def decide(self, owner: str, guide: str, request: ChooseRoute, at: int) -> End | None:
        current = self.current(owner)
        if (
            not current
            or current.guide != guide
            or current.id != request.journey
            or current.stage != "invited"
        ):
            raise ValueError("邀请已经失效。")
        if at >= current.deadline or not request.site:
            self.withdraw(owner, guide, current.id)
            return "expired" if at >= current.deadline else "declined"
        if request.site not in self.sites(owner, at):
            raise ValueError("地点已不可选，请重新观察。")
        self._advance(
            owner,
            current.model_copy(
                update={
                    "stage": "travelling",
                    "site": request.site,
                    "destination": SITES[request.site].name,
                    "deadline": at + 120_000,
                }
            ),
        )
        return None

    def witness(self, owner: str, site: str, at: int):
        """Called in the same transaction as a successful human inspection."""
        active = self.current(owner)
        if (
            active
            and active.site == site
            and active.stage == "travelling"
            and at < active.deadline
            and self._together(owner, active, at)
        ):
            self.db.execute("UPDATE outings SET witnessed_at=? WHERE owner=?", (at, owner))

    def _together(self, owner: str, active: Journey, at: int) -> bool:
        if not active.site:
            return False
        site = SITES[active.site]
        return (
            site.nearby(self.island.position(owner, at))
            and site.nearby(self.island.position(active.guide, at))
            and site.id in self.island.sense(owner, at).found
        )

    def joined(self, owner: str, active: Journey, at: int) -> bool:
        return active.stage == "waiting" and self._together(owner, active, at)

    def brief(self, guide: str, online: set[str], at: int) -> Brief | None:
        item = self.assignment(guide)
        if not item:
            return None
        owner, active = item
        return Brief(
            journey=active,
            sites=self.sites(owner, at) if active.stage == "invited" else [],
            remote=owner not in online,
            joined=owner in online and self.joined(owner, active, at),
        )

    def meet(self, owner: str, guide: str, key: str, at: int, *, present: bool) -> End | None:
        """The guide must actually arrive. Only the human's own inspection earns a human discovery."""
        active = self.current(owner)
        if not active or active.guide != guide or active.id != key or not active.site:
            raise ValueError("当前没有这个约定。")
        site = SITES[active.site]
        if active.stage == "travelling":
            if at >= active.deadline:
                self.withdraw(owner, guide, key)
                return "expired"
            if not site.nearby(self.island.position(guide, at)):
                raise ValueError("请先抵达约定的地点。")
            if site.id not in self.island.sense(guide, at).found:
                self.island.use(guide, Use(site=site.id, verb="inspect"), at)
            active = active.model_copy(update={"stage": "waiting", "deadline": at + 60_000})
            self._advance(owner, active)
        # A completed inspection with both actors present survives a disconnect.
        # Do not use an offline avatar's saved position as evidence of attendance.
        witnessed = self.db.execute(
            "SELECT witnessed_at FROM outings WHERE owner=?", (owner,)
        ).fetchone()[0]
        if (witnessed is not None and witnessed <= at) or (
            present and at < active.deadline and self.joined(owner, active, at)
        ):
            self.withdraw(owner, guide, key)
            return "together"
        if not present or at >= active.deadline:
            self.withdraw(owner, guide, key)
            return "remote"
        return None
