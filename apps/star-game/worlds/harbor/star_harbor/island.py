"""Authenticated SWP surface of the island. A remote agent follows exactly the same rules."""

from typing import TYPE_CHECKING

from star_game import SITES, Change, Motion, Reading, Sense, Use, Walk, api, now_ms
from star_world_protocol import RejectAction, Tool

from .access import Member
from .cast import POSITIONS
from .duties import DUTIES, duties
from .expedition import Expeditions
from .meetings import Meetings
from .outings import GuidedWalks
from .proposals import Proposals

if TYPE_CHECKING:
    from .society import Society


class IslandService:
    def __init__(self, society: "Society"):
        self.accounts = society.accounts
        self.world = society.port.island
        self.port = society.port
        self.parties = Expeditions(society.db, society.directory, self.accounts, self.world)
        self.society = society
        self.meetings = Meetings(self)
        self.guides = GuidedWalks(self)
        self.proposals = Proposals(self)

    def online(self) -> set[str]:
        if self.society.ac:
            return set(self.society.ac.roster.ids())
        return {m.owner for m in self.accounts.viewers("game").values()} | set(POSITIONS)

    def scene(self):
        view = self.world.scene(self.online(), now_ms())
        return self.society.ac.roster.project(view) if self.society.ac else view

    def audience(self, source: str) -> Member:
        if source in POSITIONS:
            return Member(source, "game", "agent")
        client = self.accounts.viewers("game").get(source)
        if client is None or not self.port.place.player(client.owner)[0]:
            raise RejectAction("请先进入游戏。")
        if self.society.ac and source not in self.society.ac.roster.guests():
            raise RejectAction("not_in_world")
        return client

    def look(self, ctx, _: api.Look):
        if ctx.sender not in POSITIONS and ctx.sender not in self.accounts.viewers("game"):
            raise RejectAction("需要已连接的游戏会话。")
        return self.scene()

    def sense(self, ctx, _: Sense) -> Reading:
        actor = self.audience(ctx.sender).owner
        day, lit = self.port.db.execute("SELECT day,lit FROM port").fetchone()
        record = self.world.perceive(actor, self.online(), now_ms())
        if ac := self.society.ac:
            record = record.model_copy(
                update={
                    "scene": ac.roster.project(record.scene),
                    "self_id": ac.roster.ids()[actor],
                }
            )
        return Reading(**record.model_dump(), day=day, lit=bool(lit))

    def walk(self, ctx, walk: Walk) -> Motion:
        member = self.audience(ctx.sender)
        actor = member.owner
        at = now_ms()
        try:
            online = self.online() if walk.target else set()
            if walk.target and walk.target not in SITES and self.society.ac:
                ids = self.society.ac.roster.ids()
                target = {v: k for k, v in ids.items()}.get(walk.target)
                if target is None:
                    raise RejectAction("这位同伴目前不在岛上。")
                if self.society.ac.box.blocked(actor, target):
                    raise RejectAction("approach_forbidden")
                walk = walk.model_copy(update={"target": target})
            if walk.target and walk.target not in online and walk.target not in SITES:
                raise RejectAction("这位同伴目前不在岛上。")
            route = self.world.walk(actor, walk, at, online=online)
            self.meetings.cancel(actor)
            if member.role == "human" and walk.target in POSITIONS:
                self.society.inhabitants.minds[walk.target].interrupt()
                self.world.pause(walk.target, at, route.end - at + 14000)
        except ValueError as exc:
            raise RejectAction(str(exc)) from None
        self.accounts.world_changed.set()
        text = (
            "已停下。"
            if route.start == route.end
            else f"已出发，预计 {(route.end - at) / 1000:.1f} 秒抵达。"
        )
        return Motion(text=text, route=route)

    def use(self, ctx, action: Use) -> Change:
        actor = self.audience(ctx.sender).owner
        if actor in POSITIONS:
            if action.verb == "plan":
                raise RejectAction("居民开工需要出示已同意的提议。")
            # Permissions can change after the resident has queued an action.
            # Recheck within the same transaction as the actual material transfer.
            if action.verb == "build" and action.site not in self.parties.assignments(actor):
                raise RejectAction("共建约定已结束，材料留在背包里。")
        try:
            change = self.world.use(actor, action, now_ms())
        except ValueError as exc:
            raise RejectAction(str(exc)) from None
        self.meetings.cancel(actor)
        self.parties.progress(actor, action, change)
        if action.verb == "plan":
            self.proposals.started(action.site)
        if action.verb == "inspect":
            self.guides.saw(actor, action.site, now_ms())
        if action.verb in {"plan", "build"}:
            self.accounts.activity_changed.set()
        self.accounts.world_changed.set()
        self.accounts.notify(actor)
        return change

    def tools(self) -> list[Tool]:
        common = [
            api.LOOK.bind(self.look),
            api.SENSE.bind(self.sense),
            api.WALK.bind(self.walk, atomic=True),
            api.USE.bind(self.use, atomic=True),
        ]
        if not self.society.residents:
            return common
        return [
            DUTIES.bind(lambda ctx, _: duties(self, ctx.sender)),
            *self.guides.tools(),
            *self.proposals.tools(),
            *common,
            api.APPROACH.bind(self.meetings.approach, atomic=True),
        ]
