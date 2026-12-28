"""Public activity and private account views are separate SWP contracts."""

from typing import TYPE_CHECKING

from pydantic import BaseModel, ConfigDict
from star_game import FINDINGS, SITES, Backpack, Point, describe, now_ms
from star_link import History, Line
from star_world_protocol import Payload

from .minds import report

if TYPE_CHECKING:
    from .society import Society


class Record(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)


class Contact(Record):
    id: str
    name: str
    title: str
    bio: str
    activity: str
    met: bool
    linked: bool
    enabled: bool


class Decision(Record):
    time: int
    goal: str
    action: str
    alternatives: list[str]
    source: str
    confidence: float | None
    status: str
    result: str


class Work(Record):
    site: str
    name: str
    remaining: str
    completed: bool


class Partnership(Record):
    site: str
    name: str
    contact: str


class Activity(Payload):
    """No device, private intention, invitation owner or dialogue data."""

    kind = "link.activity.v1"
    updated: int
    decisions: dict[str, list[Decision]]
    works: list[Work]
    residents: dict[str, str]


class Profile(Record):
    activity: Activity
    id: str
    name: str
    x: float
    position: Point | None
    pack: Backpack | None
    discoveries: dict[str, str]
    commitments: list[Partnership]
    contacts: list[Contact]
    pending: list[str]
    lines: list[Line]
    older: dict[str, str | None]
    model: str
    decision_model: str | None


class Views:
    def __init__(self, society: "Society"):
        self.society = society
        self.model = "本地演示"
        self.decision_model = None

    def activity(self) -> Activity:
        residents = {}
        decisions = {}
        for key, mind in self.society.inhabitants.minds.items():
            residents[key] = self.society.activity(key)
            decisions[key] = [Decision(**report(turn)) for turn in mind.recent(5)]
        works = []
        for key, site in SITES.items():
            if not site.blueprint:
                continue
            project = self.society.port.island.project(key)
            if project.planned:
                works.append(
                    Work(
                        site=key,
                        name=site.name,
                        remaining=describe(project.remaining),
                        completed=project.completed,
                    )
                )
        return Activity(updated=now_ms(), residents=residents, decisions=decisions, works=works)

    def profile(self, owner: str) -> Profile:
        app = self.society
        name, x = app.port.place.player(owner)
        island = app.port.island
        activity = self.activity()
        pack = island.sense(owner, activity.updated) if name else None
        # Limit the initial wire window per conversation, independently of other traffic.
        windows = {
            key: app.directory.page(owner, History(contact=key, limit=10)) for key in app.roles
        }
        return Profile(
            activity=activity,
            position=island.position(owner, activity.updated) if name else None,
            pack=pack,
            discoveries={key: FINDINGS[key] for key in pack.found} if pack else {},
            commitments=[
                Partnership(contact=who, site=site, name=SITES[site].name)
                for who, site in app.db.execute(
                    "SELECT actor,site FROM partnerships WHERE owner=? ORDER BY at", (owner,)
                )
            ],
            id=owner,
            name=name,
            x=x,
            model=self.model,
            decision_model=self.decision_model,
            contacts=[
                Contact(
                    **app.directory.describe(owner, item, activity.residents.get(actor, "在线"))
                )
                for actor, item in app.roles.items()
            ],
            lines=sorted(
                (line for page in windows.values() for line in page.lines),
                key=lambda line: line.time,
            ),
            older={key: page.older for key, page in windows.items()},
            pending=[
                r[0] for r in app.db.execute("SELECT actor FROM pending WHERE owner=?", (owner,))
            ],
        )
