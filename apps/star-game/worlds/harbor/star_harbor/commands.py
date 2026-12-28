"""Public actions. The deployment binds one authenticated member to one owner."""

from typing import TYPE_CHECKING

from star_game import SITES, Join, Reminder, initiative, journey, now_ms
from star_link import ContactChange, Meet, Permission, Say
from star_world_protocol import Envelope

from .access import Member
from .cast import ASSISTANT, KEEPER, POSITIONS, WORLD
from .expedition import Cooperate

if TYPE_CHECKING:
    from .society import Society


def submit(app: "Society", member: Member, event: Envelope) -> str:
    owner = member.owner
    channel = member.channel
    actor = event.to
    if event.sender != owner:
        raise ValueError("wrong owner")
    game = channel == "game"
    if game and event.kind != Join.kind and not app.port.place.player(owner)[0]:
        return "请先选择一个昵称进入星港。"
    if actor == WORLD:
        if not game:
            return "请先进入游戏。"
        online = app.island.online() if event.kind == Join.kind else None
        return app.port.human(owner, event, member.role, online=online)
    book = app.directory
    rel = book.relation(owner, actor)
    if event.kind == ContactChange.kind:
        contact = event.decode(ContactChange)
        if not rel.met:
            return "请先在游戏中认识这位角色。"
        book.update(owner, actor, linked=contact.linked)
        if not contact.linked:
            app.chats.permission(owner, actor, False)
            app.island.proposals.preference(owner, actor, False)
            app.island.parties.forget(owner, actor)
            app.island.guides.withdraw(owner, actor)
            app.inhabitants.minds[actor].interrupt()
            app.db.execute(
                "DELETE FROM light_notices WHERE owner=? AND companion=?", (owner, actor)
            )
        return ""
    if not game and actor not in (ASSISTANT, KEEPER) and not rel.linked:
        return "请先在游戏中添加这位联系人。"
    if event.kind in (initiative.Preference.kind, initiative.Answer.kind):
        if member.role != "human":
            return "共建提议需要玩家本人决定。"
        service = app.island.proposals
        try:
            if event.kind == initiative.Preference.kind:
                service.preference(owner, actor, event.decode(initiative.Preference).enabled)
            else:
                service.answer(owner, actor, event.decode(initiative.Answer), channel)
        except ValueError as error:
            return str(error)
        return ""
    if event.kind in (journey.Invite.kind, journey.Withdraw.kind):
        try:
            if event.kind == journey.Invite.kind:
                app.island.guides.invite(owner, actor, channel, now_ms())
            else:
                app.island.guides.withdraw(owner, actor, key=event.decode(journey.Withdraw).journey)
        except ValueError as error:
            return str(error)
        return ""
    if event.kind == Cooperate.kind:
        site = event.decode(Cooperate).site
        if error := app.island.parties.invite(owner, actor, site):
            return error
        book.append(owner, actor, f"可以帮我一起建{SITES[site].name}吗？", channel, mine=True)
        book.append(owner, actor, book.recall(owner, actor)["共建约定"], channel)
        app.inhabitants.wake(actor, event.id)
        return ""
    if game and event.kind == Meet.kind:
        event.decode(Meet)
        at = now_ms()
        if not app.port.island.together(owner, actor, at):
            return "请先走近这位同伴。"
        app.island.meetings.welcome(owner, actor, at)
        return ""
    if game and event.kind == Reminder.kind:
        event.decode(Reminder)
        if actor != KEEPER:
            return "请委托守塔人。"
        app.island.meetings.introduce(owner, actor)
        book.update(owner, actor, linked=True, enabled=True)
        book.append(owner, actor, "星渡号靠岸时请提醒我。", "game", mine=True)
        book.append(owner, actor, app.chats.request(owner, "watch"), "game")
        return ""
    if event.kind == Permission.kind and actor == KEEPER:
        app.chats.permission(owner, actor, event.decode(Permission).enabled)
        return ""
    if event.kind != Say.kind or (game and not rel.met):
        return "请先和这位角色打个招呼。"
    say = event.decode(Say)
    if game and actor in POSITIONS:
        if not app.port.island.together(owner, actor, now_ms()):
            return "已离开交谈范围，走近同伴或通过 Star Link 继续聊。"
        if not app.island.parties.assignments(actor) and not app.island.guides.routes.assignment(
            actor
        ):
            app.inhabitants.minds[actor].interrupt()
            app.port.island.pause(actor, now_ms(), 30000)
    return app.chats.enqueue(member, actor, say)
