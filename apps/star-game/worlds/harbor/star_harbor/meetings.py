"""One explicit request to talk. Arrival and admission are decisions of the World and resident."""

from typing import TYPE_CHECKING, Literal
from uuid import uuid4

from star_game import Walk, api, now_ms
from star_world_protocol import Payload, RejectAction

from .cast import KEEPER, POSITIONS

if TYPE_CHECKING:
    from .island import IslandService


class Meeting(Payload):
    kind = "meeting.status.v1"
    ticket: str
    resident: str
    status: Literal["travelling", "met", "missed"]


class Visitor(Payload):
    kind = "resident.visitor.v1"
    ticket: str
    resident: str
    session: str
    owner: str
    due: int


class Meetings:
    """One outstanding destination per avatar. Only the originating session opens a chat."""

    def __init__(self, island: "IslandService"):
        self.island = island
        self.port = island.port
        self.db = self.port.db
        self.db.execute("""CREATE TABLE IF NOT EXISTS island_meetings (
            owner TEXT PRIMARY KEY, session TEXT NOT NULL, ticket TEXT NOT NULL,
            resident TEXT NOT NULL, status TEXT NOT NULL)""")

    def read(self, owner: str, session: str) -> Meeting | None:
        row = self.db.execute(
            "SELECT ticket,resident,status FROM island_meetings WHERE owner=? AND session=?",
            (owner, session),
        ).fetchone()
        return Meeting(ticket=row[0], resident=row[1], status=row[2]) if row else None

    def cancel(self, owner: str):
        updated = self.db.execute(
            "UPDATE island_meetings SET status='missed' WHERE owner=? AND status='travelling'",
            (owner,),
        )
        if updated.rowcount:
            self.island.accounts.notify(owner)

    def approach(self, ctx, request: api.Approach) -> api.Visit:
        member = self.island.audience(ctx.sender)
        if member.role != "human" or request.resident not in POSITIONS:
            raise RejectAction("请选择岛上的常驻居民。")
        motion = self.island.walk(ctx, Walk(target=request.resident))
        ticket = uuid4().hex
        self.db.execute(
            "INSERT OR REPLACE INTO island_meetings VALUES (?,?,?,?,'travelling')",
            (member.owner, ctx.sender, ticket, request.resident),
        )
        visit = Visitor(
            ticket=ticket,
            resident=request.resident,
            session=ctx.sender,
            owner=member.owner,
            due=motion.route.end,
        )
        self.port.agenda.schedule(ticket, "visits", visit, when=visit.due / 1000)
        return api.Visit(ticket=ticket, route=motion.route, text=motion.text)

    def _pending(self, visit: Visitor) -> bool:
        current = self.read(visit.owner, visit.session)
        return bool(
            current
            and current.status == "travelling"
            and current.ticket == visit.ticket
            and current.resident == visit.resident
        )

    def arrive(self, visit: Visitor):
        if self._pending(visit):
            self.port.agenda.send(visit.resident, visit)

    def receive(self, actor: str, visit: Visitor):
        if actor != visit.resident or not self._pending(visit):
            return
        at = now_ms()
        member = self.island.accounts.viewers("game").get(visit.session)
        if (
            not member
            or member.owner != visit.owner
            or not visit.due <= at <= visit.due + 14000
            or not self.port.island.together(visit.owner, actor, at)
        ):
            self.cancel(visit.owner)
            return
        self.welcome(visit.owner, actor, at)
        self.db.execute("UPDATE island_meetings SET status='met' WHERE owner=?", (visit.owner,))
        self.island.accounts.notify(visit.owner)
        self.island.accounts.world_changed.set()

    def welcome(self, owner: str, actor: str, at: int):
        self.island.society.inhabitants.minds[actor].interrupt()
        self.port.island.pause(actor, at, 30000)
        self.introduce(owner, actor)

    def introduce(self, owner: str, actor: str):
        self.port.place.move(owner, POSITIONS[actor])
        book = self.port.directory
        if book.relation(owner, actor).met:
            return
        name = self.port.place.player(owner)[0]
        day = self.port.place.day
        text = (
            f"{name}，欢迎来潮生岛。今晚我守灯，你想听星渡号的消息，还是一起放盏河灯？"
            if actor == KEEPER
            else f"{name}，我刚把船绳理好。来坐坐？这里放的河灯能一路漂到对岸。"
        )
        book.update(owner, actor, met=True)
        book.remember(owner, actor, "相识", f"第 {day} 夜，你和{name}在潮生岛初次见面。")
        book.append(owner, actor, text, "game")
