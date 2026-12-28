"""Connect the generic approval log to the island's construction and private inbox."""

from typing import TYPE_CHECKING
from uuid import uuid4

from pydantic import BaseModel, ConfigDict
from star_agent import Approval, Approvals, ApprovalUnavailable, Invocation
from star_game import SITES, Use, api, describe, initiative, now_ms
from star_world_protocol import Receipt, RejectAction

from .cast import POSITIONS, WORLD

if TYPE_CHECKING:
    from .island import IslandService


DAY = 24 * 60 * 60
MAX_OPEN = 16


class Opening(BaseModel):
    """Private observation for one resident. No identity of a human or device."""

    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)
    site: str
    invitation: str


class Initiative(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)
    permit: str | None = None
    opening: Opening | None = None


_PURPOSE = {
    "bridge": "过了桥就能一起去北岸找遗迹。",
    "shelter": "以后走累了，在东边也有个歇脚的地方。",
    "beacon": "用潮汐遗迹的晶石，可以把北岸照亮。",
}


def _site(task: Approval) -> str:
    call = task.call
    if call.permission != (WORLD, api.USE.name, api.USE.revision):
        raise ValueError("不支持这份约定。")
    action = Use.model_validate(call.params)
    if action.verb != "plan" or action.site not in _PURPOSE:
        raise ValueError("这份约定不能用于开工。")
    return action.site


def _proposal(task: Approval) -> initiative.Proposal:
    site = SITES[_site(task)]
    return initiative.Proposal(
        id=task.id,
        resident=task.actor,
        site=site.id,
        name=site.name,
        materials=describe(site.blueprint),
        expires=int(task.expires * 1000),
        status=task.status,
    )


class Proposals:
    def __init__(self, island: "IslandService"):
        self.island = island
        self.society = island.society
        self.book = self.society.directory
        self.db = self.society.db
        self.reviews = Approvals(self.db, clock=lambda: now_ms() / 1000)
        self.db.execute("""CREATE TABLE IF NOT EXISTS invitation_grants(
            owner TEXT, resident TEXT, permit TEXT UNIQUE, enabled_at INTEGER,
            next_ms INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(owner,resident))""")
        self.db.execute("""CREATE INDEX IF NOT EXISTS due_invites
            ON invitation_grants(resident,next_ms,enabled_at) WHERE permit IS NOT NULL""")

    def _available(self, owner, actor):
        rel = self.book.relation(owner, actor)
        return rel.met and rel.linked

    def preference(self, owner, actor, enabled):
        if not enabled:
            # Keep the rate limit when the person disables and re-enables invitations.
            self.db.execute(
                "UPDATE invitation_grants SET permit=NULL WHERE owner=? AND resident=?",
                (owner, actor),
            )
            for item in self.reviews.active(actor=actor, reviewer=owner):
                self.reviews.cancel(item.id, actor=actor, reviewer=owner)
            self.society.inhabitants.minds[actor].interrupt()
            return
        if not self._available(owner, actor):
            raise ValueError("先认识这位居民并添加到 Star Link。")
        permit = uuid4().hex
        changed = self.db.execute(
            """INSERT INTO invitation_grants(owner,resident,permit,enabled_at) VALUES(?,?,?,?)
            ON CONFLICT(owner,resident) DO UPDATE SET permit=excluded.permit,
            enabled_at=excluded.enabled_at WHERE invitation_grants.permit IS NULL""",
            (owner, actor, permit, now_ms()),
        )
        if changed.rowcount:
            self.society.inhabitants.wake(actor, permit)

    def read(self, owner):
        allowed = [
            row[0]
            for row in self.db.execute(
                "SELECT resident FROM invitation_grants WHERE owner=? AND permit IS NOT NULL ORDER BY resident",
                (owner,),
            )
        ]
        tasks = self.reviews.active(reviewer=owner, limit=1)
        return initiative.Inbox(enabled=allowed, proposal=_proposal(tasks[0]) if tasks else None)

    def opportunity(self, actor) -> Initiative:
        active = self.reviews.active(actor=actor)
        for task in active:
            if task.status == "approved":
                return Initiative(opening=Opening(site=_site(task), invitation=task.id))
        if len(active) < MAX_OPEN:
            # Each resident has at most MAX_OPEN pending reviews and each
            # visitor at most one. A busy visitor cannot starve the next one.
            rows = self.db.execute(
                """SELECT owner,permit FROM invitation_grants WHERE resident=? AND permit IS NOT NULL
                AND next_ms<=? ORDER BY next_ms,enabled_at,owner LIMIT ?""",
                (actor, now_ms(), len(POSITIONS) * MAX_OPEN + 1),
            )
            for owner, permit in rows:
                if not self.reviews.active(reviewer=owner) and self._available(owner, actor):
                    return Initiative(permit=permit)
        return Initiative()

    def _note(self, owner, actor, text):
        self.book.append(owner, actor, text, "system")
        self.island.accounts.notify(owner)

    def suggest(self, ctx, command: initiative.Suggest):
        actor = ctx.sender
        at = now_ms()
        if actor not in POSITIONS or self.opportunity(actor).permit != command.permit:
            raise RejectAction("当前无法发出这份提议。")
        site = SITES.get(command.site)
        world = self.island.world
        if (
            not site
            or not site.blueprint
            or world.project(site.id).planned
            or (site.north and not world.project("bridge").completed)
            or self.island.parties.assignments(actor)
            or self.island.guides.routes.assignment(actor)
        ):
            raise RejectAction("请先确认工程和手头的约定。")
        row = self.db.execute(
            """UPDATE invitation_grants SET permit=?,next_ms=? WHERE resident=? AND permit=?
            AND next_ms<=? RETURNING owner""",
            (uuid4().hex, at + DAY * 1000, actor, command.permit, at),
        ).fetchone()
        if not row:
            raise RejectAction("提议许可已过期。")
        owner = row[0]
        self.reviews.prune()
        call = Invocation(
            peer=WORLD,
            name=api.USE.name,
            revision=api.USE.revision,
            params=Use(site=site.id, verb="plan").model_dump(),
        )
        self.reviews.propose(actor, owner, call, lifetime=DAY)
        self._note(
            owner,
            actor,
            f"我想和你一起建{site.name}。{_PURPOSE[site.id]}你愿意吗？你点头后我再去开工。",
        )
        return Receipt(text="已发出共建邀请，等旅人答复。")

    def answer(self, owner, actor, response: initiative.Answer, channel):
        request = self.read(owner).proposal
        if (
            not request
            or request.resident != actor
            or request.id != response.invitation
            or not self._available(owner, actor)
        ):
            raise ValueError("这份提议已结束。")
        try:
            if request.status == "approved":
                if response.accept:
                    raise ValueError("已经同意过这份提议。")
                self.reviews.cancel(request.id, actor=actor, reviewer=owner)
                text = f"先别开工，我收回这次建{request.name}的约定。"
            else:
                self.reviews.decide(request.id, actor=actor, reviewer=owner, accept=response.accept)
                text = (
                    f"好，一起建{request.name}吧。"
                    if response.accept
                    else f"这次先不建{request.name}了。"
                )
        except ApprovalUnavailable:
            raise ValueError("这份提议已结束。") from None
        self.book.append(owner, actor, text, channel, mine=True)
        if response.accept:
            self.island.world.pause(actor, now_ms(), 0)
            self.society.inhabitants.wake(actor, request.id)
        else:
            self.society.inhabitants.minds[actor].interrupt()

    def started(self, site):
        """Invalidate stale offers when any participant opens the same plot."""
        for actor in POSITIONS:
            for task in self.reviews.active(actor=actor):
                if _site(task) == site:
                    self.reviews.cancel(task.id, actor=actor, reviewer=task.reviewer)
                    self._note(
                        task.reviewer, actor, f"{SITES[site].name}已经动工，之前的提议就先作罢。"
                    )

    def open(self, ctx, command: initiative.Open):
        if ctx.sender not in POSITIONS:
            raise RejectAction("仅限提议的居民。")
        try:
            return self.reviews.execute(command.invitation, actor=ctx.sender, apply=self._start)
        except ValueError as error:
            text = "这份提议已结束。" if isinstance(error, ApprovalUnavailable) else str(error)
            raise RejectAction(text) from None

    def _start(self, task: Approval):
        owner, actor, site = task.reviewer, task.actor, _site(task)
        if not self._available(owner, actor):
            raise ValueError("联系许可已撤回。")
        change = self.island.world.use(actor, Use.model_validate(task.call.params), now_ms())
        if reason := self.island.parties.invite(owner, actor, site):
            raise ValueError(reason)
        self.started(site)
        self._note(
            owner, actor, f"我已经到{SITES[site].name}的工地了。接下来我去找材料，有进展再告诉你。"
        )
        self.island.accounts.world_changed.set()
        self.island.accounts.activity_changed.set()
        return change

    def tools(self):
        return [api.SUGGEST.bind(self.suggest, atomic=True), api.OPEN.bind(self.open, atomic=True)]
