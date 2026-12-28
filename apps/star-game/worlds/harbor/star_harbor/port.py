"""World rules and plans. Neither the decision API nor a browser drives the clock."""

import sqlite3
import time
from uuid import uuid4

from star_agent import Agenda, Job
from star_game import Arrival, Dusk, Harbor, Island, Join, Lantern, Move, Settlement, now_ms
from star_link import RelationshipStore
from star_world_protocol import Envelope, Payload

from .cast import KEEPER, PIER, POSITIONS, REPLAY_WINDOW, RESIDENTS, SHIP, WORLD


class Voyage(Payload):
    kind = "harbor.voyage.v1"
    day: int
    action: str


class SharedLight(Payload):
    kind = "harbor.shared-light.v1"
    owner: str
    day: int
    light: str
    notify: bool


class Port:
    beacon_ms = 15_000

    def __init__(
        self,
        db: sqlite3.Connection,
        interval: float,
        directory: RelationshipStore,
        *,
        residents: bool = True,
    ):
        self.db = db
        self.interval = interval
        self.place = Settlement(db)
        self.island = Island(db)
        self.directory = directory
        self.agenda = Agenda(db, WORLD, replay_window=REPLAY_WINDOW)
        with db:
            for key, resident in RESIDENTS.items() if residents else ():
                self.island.join(key, resident.name, "agent", now_ms(), spawn=resident.spawn)
            for uid, name in db.execute(
                "SELECT id,name FROM residents WHERE id NOT IN (SELECT id FROM island_actors)"
            ).fetchall():
                self.island.join(uid, name, "human", now_ms())
            if residents and not self.place.day:
                self.dusk()

    def dusk(self):
        day = self.place.day + 1
        self.db.execute("UPDATE port SET day=?,lit=0,due=NULL", (day,))
        self.place.record("dusk")
        self.agenda.send(KEEPER, Dusk(day=day))
        self.agenda.schedule(
            f"timeout-{day}",
            "clock",
            Voyage(day=day, action="timeout"),
            when=time.time() + max(2, self.interval / 2),
        )

    def react(self, event: Envelope):
        if event.sender != KEEPER:
            raise ValueError("只有当班守塔人能点灯。")
        day, lit, _ = self.db.execute("SELECT day,lit,due FROM port").fetchone()
        if not Harbor(KEEPER, day, bool(lit)).apply(event):
            raise ValueError("这次点灯已经过期或完成。")
        due = now_ms() + round(1000 * self.interval)
        self.db.execute("UPDATE port SET lit=1,due=?", (due,))
        self.place.record("lit")
        self.agenda.schedule(
            f"dock-{day}", "clock", Voyage(day=day, action="dock"), when=due / 1000
        )

    async def plan(self, job: Job):
        trip = job.event.decode(Voyage)

        def apply():
            day, lit = self.db.execute("SELECT day,lit FROM port").fetchone()
            if day != trip.day:
                return
            if trip.action == "timeout":
                if not lit:
                    self.place.record("delay")
                    self.dusk()
                return
            if lit:
                self.place.record("arrival")
                self.island.provision(now_ms())
                self.db.execute("UPDATE port SET last_arrival=?", (day,))
                for actor in POSITIONS:
                    self.agenda.send(actor, Arrival(ship=SHIP, pier=PIER, day=day))
                self.dusk()

        return apply

    def human(self, uid: str, event: Envelope, role="human", *, online: set[str] | None = None):
        if event.kind == Join.kind:
            self.place.join(uid, event.decode(Join).name)
            self.island.join(uid, event.decode(Join).name, role, now_ms(), online=online)
        elif event.kind == Move.kind:
            self.place.move(uid, event.decode(Move).x)
        elif event.kind == Lantern.kind:
            lamp = event.decode(Lantern)
            actor = lamp.companion
            if actor not in POSITIONS or not self.directory.relation(uid, actor).met:
                return "请先走近这位角色，打个招呼。"
            if not self.island.together(uid, actor, now_ms()):
                return "请走到同伴身边再一起放灯。"
            if lamp.notify and not self.directory.relation(uid, actor).linked:
                return "请先把这位角色添加到 Star Link。"
            self.place.move(uid, POSITIONS[actor])
            key = uuid4().hex
            self.place.light(key, uid, actor, lamp.notify)
            text = "我们一起放一盏河灯吧。" + (
                "漂过浮标后，请发消息告诉我。" if lamp.notify else ""
            )
            self.directory.append(uid, actor, text, "game", mine=True)
            self.agenda.send(
                actor, SharedLight(owner=uid, day=self.place.day, light=key, notify=lamp.notify)
            )
        else:
            return "星港无法识别此操作。"
        return ""

    def ship_status(self):
        lit, due, day = self.db.execute("SELECT lit,due,last_arrival FROM port").fetchone()
        if lit and due:
            seconds = max(0, (due - now_ms() + 999) // 1000)
            return (
                f"{SHIP}停靠在{PIER}，下一班预计还有 {seconds} 秒到港。"
                if day and seconds > self.interval * 0.855
                else f"{SHIP}正在驶往{PIER}，预计还有 {seconds} 秒靠岸。"
            )
        return f"{SHIP}将停靠在{PIER}，正在等待灯塔的信号。"
