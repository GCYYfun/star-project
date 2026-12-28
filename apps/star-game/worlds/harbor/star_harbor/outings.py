"""Bridge world-verified expeditions and private relationship updates."""

from typing import TYPE_CHECKING

from star_game import FINDINGS, SITES, api, journey, now_ms
from star_world_protocol import Receipt, RejectAction

from .cast import POSITIONS

if TYPE_CHECKING:
    from .island import IslandService


class GuidedWalks:
    def __init__(self, island: "IslandService"):
        self.island = island
        self.world = island.world
        self.contacts = island.society.directory
        self.accounts = island.accounts
        self.routes = journey.Outings(island.society.db, self.world)

    def invite(self, owner, guide, channel, at, *, record=True):
        relation = self.contacts.relation(owner, guide)
        if not (relation.met and relation.linked):
            raise ValueError("先见面并添加到 Star Link，才能约好一起探索。")
        if channel == "game" and not self.world.together(owner, guide, at):
            raise ValueError("请先走近同伴。")
        invitation = self.routes.invite(owner, guide, at)
        self.world.pause(guide, at, 0)
        if record:
            self.contacts.append(owner, guide, "一起探险吧，你想去哪里？", channel, mine=True)
        self.accounts.world_changed.set()
        self.island.society.inhabitants.wake(guide, invitation.id)

    def withdraw(self, owner, guide, *, key=None):
        current = self.routes.current(owner)
        if key is None:
            if not current or current.guide != guide:
                return
            key = current.id
        self.routes.withdraw(owner, guide, key)
        self.island.society.inhabitants.minds[guide].interrupt()
        self.accounts.notify(owner)

    def _assigned(self, guide, key):
        item = self.routes.assignment(guide)
        if guide not in POSITIONS or not item or item[1].id != key:
            raise RejectAction("这次探险约定已失效。")
        owner, active = item
        if not self.contacts.relation(owner, guide).linked:
            raise RejectAction("联系许可已撤销。")
        return owner, active

    def _note(self, owner, guide, text, *, memory: str | None = None):
        if memory:
            self.contacts.remember(owner, guide, "结伴探险", memory)
        self.contacts.append(owner, guide, text, "system")
        self.accounts.notify(owner)

    def decide(self, ctx, answer):
        owner, trip = self._assigned(ctx.sender, answer.journey)
        try:
            result = self.routes.decide(owner, trip.guide, answer, now_ms())
        except ValueError as error:
            raise RejectAction(str(error)) from None
        if result == "declined":
            text = "现在我不太方便走远，等会儿再约吧。"
        elif result == "expired":
            text = "错过约定的时间了，我们下次再出发吧。"
        else:
            text = f"我想带你去{SITES[answer.site].name}。到了以后，一起调查那里吧。你要是先离岛，我会把见闻发给你。"
        self._note(owner, trip.guide, text)
        return Receipt(text="已答复探险邀约。")

    def check_in(self, ctx, request):
        owner, trip = self._assigned(ctx.sender, request.journey)
        try:
            self._meet(owner, trip, now_ms())
        except ValueError as error:
            raise RejectAction(str(error)) from None
        return Receipt(text="已核实探险进度。")

    def saw(self, owner, site, at):
        trip = self.routes.current(owner)
        if not trip or trip.site != site:
            return
        if trip.stage == "waiting":
            self._meet(owner, trip, at)
        elif trip.stage == "travelling":
            self.routes.witness(owner, site, at)

    def _meet(self, owner, trip, at):
        guide = trip.guide
        result = self.routes.meet(owner, guide, trip.id, at, present=owner in self.island.online())
        self.accounts.world_changed.set()
        name = SITES[trip.site].name
        memory = None
        if result == "together":
            text = f"这就是我们在{name}一起找到的线索。" + FINDINGS[trip.site]
            memory = f"那次我们在{name}一起调查。" + FINDINGS[trip.site]
        elif result == "remote":
            memory = f"那次我独自调查了{name}，没能和你会合。" + FINDINGS[trip.site]
            text = f"我先去了一趟{name}。" + FINDINGS[trip.site] + " 等你回来，也可以亲自去看看。"
        elif result == "expired":
            text = f"这次没赶到{name}。我们改天再约吧。"
        elif trip.stage == "travelling":
            text = f"我到{name}了，在这里等你一分钟。靠近后调查一下吧。"
        else:
            return
        self._note(owner, guide, text, memory=memory)

    def tools(self):
        return [
            api.CHOOSE.bind(self.decide, atomic=True),
            api.CHECK_IN.bind(self.check_in, atomic=True),
        ]
