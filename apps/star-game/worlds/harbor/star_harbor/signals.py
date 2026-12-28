"""Dispatch authenticated service commands and follow-up work between residents."""

from typing import TYPE_CHECKING

from star_agent import Job
from star_game import Arrival, Dusk, now_ms
from star_world_protocol import Envelope

from .cast import (
    FERRYMAN,
    KEEPER,
    PIER,
    POSITIONS,
    ROLES,
    WORLD,
    AnswerHelp,
    Ask,
    CheckBeacon,
    Coordinate,
    FollowLight,
    Reply,
    Sighting,
)
from .meetings import Visitor
from .port import SharedLight

if TYPE_CHECKING:
    from .society import Society


class Signals:
    def __init__(self, app: "Society"):
        self.db = app.db
        self.agendas = app.agendas
        self.accounts = app.accounts
        self.chats = app.chats
        self.directory = app.directory
        self.port = app.port
        self.island = app.island
        self.inhabitants = app.inhabitants

    async def world_plan(self, job: Job):
        if job.event.kind == Visitor.kind:
            visit = job.event.decode(Visitor)
            return lambda: self.island.meetings.arrive(visit)
        commit = await self.port.plan(job)

        def update():
            commit()
            self.accounts.world_changed.set()

        return update

    def receive(self, event: Envelope):
        if event.sender not in self.agendas:
            raise ValueError("Unrecognized service principal")
        actor = event.to
        if actor == WORLD:
            self.port.react(event)
            self.accounts.world_changed.set()
            return
        agent = self.agendas[actor]
        if event.sender == WORLD and event.kind == Dusk.kind and actor == KEEPER:
            self.inhabitants.wake(actor, event.id, event.decode(Dusk).day)
        elif event.sender in POSITIONS and event.kind == Coordinate.kind:
            self.island.parties.coordinate(
                event.sender, actor, event.decode(Coordinate).site, event.id
            )
            self.inhabitants.wake(actor, event.id)
        elif event.sender in POSITIONS and event.kind == AnswerHelp.kind:
            response = event.decode(AnswerHelp)
            self.island.parties.answer(actor, event.sender, response.offer, response.accept)
            self.inhabitants.wake(actor, event.id)
            self.inhabitants.wake(event.sender, event.id)
        elif event.sender == WORLD and event.kind == Arrival.kind:
            arrival = event.decode(Arrival)
            if actor == KEEPER:
                self.chats.arrivals(arrival)

        elif event.sender == WORLD and event.kind == Visitor.kind:
            self.island.meetings.receive(actor, event.decode(Visitor))
        elif event.sender == WORLD and event.kind == SharedLight.kind:
            shared = event.decode(SharedLight)
            self.shared_light(actor, shared, event.id)
        elif event.sender in POSITIONS and event.kind == CheckBeacon.kind:
            # The other observer only needs the public lantern identifier.
            key = event.decode(CheckBeacon).light
            row = self.db.execute(
                "SELECT at FROM lanterns WHERE id=? AND companion=?", (key, event.sender)
            ).fetchone()
            if row and now_ms() >= row[0] + self.port.beacon_ms:
                agent.send(event.sender, Sighting(light=key), reply_to=event.id)
        elif event.sender in POSITIONS and event.kind == Sighting.kind:
            self.sighting(actor, event.sender, event.decode(Sighting).light)
        elif event.kind in (Ask.kind, Reply.kind):
            self.chats.relay(event)
        else:
            raise ValueError("Unsupported service command")

    def shared_light(self, actor, shared, key):
        uid = shared.owner
        name = self.port.place.player(uid)[0]
        fact = f"第 {shared.day} 夜，我和{name}在{PIER}一起放了河灯。"
        self.directory.remember(uid, actor, "共同经历", fact)
        answer = (
            "我把灯芯拨亮了。你看，它正沿着灯塔的倒影往外漂。"
            if actor == KEEPER
            else "我用船桨轻轻推了它一把。等它绕过浮标，我替你看着。"
        )
        if shared.notify:
            answer += " 过了浮标，我就给你发消息。"
        self.directory.append(uid, actor, answer, "game")
        at = self.db.execute("SELECT at FROM lanterns WHERE id=?", (shared.light,)).fetchone()[0]
        self.agendas[actor].schedule(
            "light." + key,
            "lookout",
            FollowLight(light=shared.light),
            when=(at + self.port.beacon_ms) / 1000,
        )
        self.accounts.notify(uid)

    def sighting(self, actor, observer, key):
        row = self.db.execute(
            "SELECT owner,day FROM lanterns WHERE id=? AND companion=?", (key, actor)
        ).fetchone()
        if not row:
            return
        owner, day = row
        report = f"第 {day} 夜我们一起放的河灯漂过了东边的浮标，正朝对岸去。"
        self.directory.remember(owner, actor, "河灯去向", report)
        requested = self.db.execute("DELETE FROM light_notices WHERE light=?", (key,)).rowcount
        if requested and self.directory.relation(owner, actor).linked:
            text = f"{ROLES[observer].name}刚帮我确认了，" + report
            self.directory.append(owner, actor, text, "system")
            self.accounts.notify(owner)

    async def plan(self, actor, job: Job):
        if job.event.kind == FollowLight.kind:
            light = job.event.decode(FollowLight)

            def observe():
                observer = FERRYMAN if actor == KEEPER else KEEPER
                self.agendas[actor].send(observer, CheckBeacon(light=light.light))

            return observe
        return await self.chats.plan(actor, job)
