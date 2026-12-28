"""Player actions and the world's public, durable state."""

import sqlite3
import time
from typing import Literal

from pydantic import BaseModel, Field
from star_world_protocol import Payload


class Join(Payload):
    kind = "world.join.v1"
    name: str = Field(min_length=1, max_length=12)


class Move(Payload):
    kind = "world.move.v1"
    x: float = Field(ge=0, le=1)


class Lantern(Payload):
    kind = "harbor.lantern.v1"
    companion: str = Field(min_length=1, max_length=96)
    notify: bool = False


class Reminder(Payload):
    kind = "harbor.reminder.v1"


def now_ms() -> int:
    return time.time_ns() // 1_000_000


class Settlement:
    def __init__(self, db: sqlite3.Connection):
        self.db = db
        db.executescript("""
            CREATE TABLE IF NOT EXISTS residents (id TEXT PRIMARY KEY,name TEXT,x REAL);
            CREATE TABLE IF NOT EXISTS lanterns (
                id TEXT PRIMARY KEY, owner TEXT, companion TEXT, day INTEGER, at INTEGER);
            CREATE TABLE IF NOT EXISTS light_notices (
                light TEXT PRIMARY KEY, owner TEXT, companion TEXT);
            CREATE TABLE IF NOT EXISTS port_events (
                id INTEGER PRIMARY KEY, kind TEXT, day INTEGER, at INTEGER);
            CREATE TABLE IF NOT EXISTS port (
                id INTEGER PRIMARY KEY, day INTEGER, lit INTEGER, due INTEGER,
                last_arrival INTEGER);
            INSERT OR IGNORE INTO port VALUES (1,0,0,NULL,0);
        """)

    def player(self, owner: str):
        return self.db.execute("SELECT name,x FROM residents WHERE id=?", (owner,)).fetchone() or (
            "",
            0.5,
        )

    def join(self, owner: str, name: str):
        if not name.isprintable() or not name.strip():
            raise ValueError("invalid name")
        self.db.execute(
            "INSERT INTO residents VALUES (?,?,0.5) ON CONFLICT(id) "
            "DO UPDATE SET name=excluded.name",
            (owner, name.strip()),
        )

    def move(self, owner: str, x: float):
        self.db.execute("UPDATE residents SET x=? WHERE id=?", (x, owner))

    def light(self, key: str, owner: str, companion: str, notify: bool):
        self.db.execute(
            "INSERT INTO lanterns VALUES(?,?,?,?,?)", (key, owner, companion, self.day, now_ms())
        )
        if notify:
            self.db.execute("INSERT INTO light_notices VALUES(?,?,?)", (key, owner, companion))

    @property
    def day(self) -> int:
        return self.db.execute("SELECT day FROM port").fetchone()[0]

    @property
    def lit(self) -> bool:
        return bool(self.db.execute("SELECT lit FROM port WHERE id=1").fetchone()[0])

    def record(self, kind: str):
        self.db.execute(
            "INSERT INTO port_events(kind,day,at) VALUES(?,?,?)", (kind, self.day, now_ms())
        )
        self.db.execute("DELETE FROM port_events WHERE id <= (SELECT max(id)-24 FROM port_events)")

    def snapshot(self, online: set[str], ship: str, pier: str, interval: float):
        day, lit, due = self.db.execute("SELECT day,lit,due FROM port").fetchone()
        return dict(
            day=day,
            lit=bool(lit),
            nextArrival=due,
            ship=ship,
            pier=pier,
            interval=interval,
            now=now_ms(),
            players=[
                dict(id=i, name=name, x=x)
                for i, name, x in self.db.execute("SELECT id,name,x FROM residents")
                if i in online
            ],
            lanterns=[
                dict(id=i, at=at)
                for i, at in self.db.execute(
                    "SELECT id,at FROM lanterns WHERE at>? ORDER BY at DESC LIMIT 32",
                    (now_ms() - 45000,),
                )
            ],
            events=[
                dict(id=i, kind=k, day=d, at=t)
                for i, k, d, t in self.db.execute(
                    "SELECT id,kind,day,at FROM port_events ORDER BY id"
                )
            ],
        )


class PublicPlayer(BaseModel):
    id: str
    name: str
    x: float = Field(ge=0, le=1)


class PublicLight(BaseModel):
    id: str
    at: int


class LogEvent(BaseModel):
    id: int
    kind: Literal["dusk", "arrival", "delay", "lit"]
    day: int
    at: int


class HarborView(Payload):
    """Only public facts may be projected to world spectators."""

    kind = "harbor.snapshot.v1"
    day: int
    lit: bool
    ship: str
    pier: str
    interval: float
    now: int
    nextArrival: int | None
    players: list[PublicPlayer]
    lanterns: list[PublicLight]
    events: list[LogEvent]
