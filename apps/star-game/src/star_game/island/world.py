"""Authority for movement, local interaction and shared progress.

One command runs inside its host transaction, including any external idempotency receipt.
Time is injected. No background loop, sockets or model calls are needed to simulate the island.
"""

import json
import sqlite3

from .economy import Work
from .entities import (
    Actor,
    Backpack,
    Change,
    Fact,
    Items,
    Perception,
    Point,
    Project,
    Role,
    Route,
    Scene,
    Use,
    Walk,
)
from .routes import approach, steer, travel
from .terrain import SITES, SPAWN, TREES

SCHEMA = """
    CREATE TABLE IF NOT EXISTS island_actors (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL, route TEXT NOT NULL,
        pack TEXT NOT NULL, activity TEXT NOT NULL, until_ms INTEGER NOT NULL,
        pause_ms INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS island_sites (
        id TEXT PRIMARY KEY, ready INTEGER NOT NULL, project TEXT
    );
    CREATE TABLE IF NOT EXISTS island_camp (
        id INTEGER PRIMARY KEY CHECK (id=1), stores TEXT NOT NULL, consumed INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS island_history (
        id INTEGER PRIMARY KEY, at INTEGER, actor TEXT, site TEXT, text TEXT
    );
"""


class Island:
    def __init__(self, db: sqlite3.Connection):
        self.db = db
        db.executescript(SCHEMA)
        with db:
            db.execute(
                "INSERT OR IGNORE INTO island_camp VALUES (1,?,0)", (Items().model_dump_json(),)
            )
            for site in SITES.values():
                project = Project(site=site.id, need=site.blueprint) if site.blueprint else None
                db.execute(
                    "INSERT OR IGNORE INTO island_sites VALUES (?,0,?)",
                    (site.id, project.model_dump_json() if project else None),
                )

    def join(
        self,
        actor: str,
        name: str,
        role: Role,
        at: int,
        *,
        spawn: Point = SPAWN,
        online: set[str] | None = None,
    ) -> None:
        if not name.strip() or not name.isprintable() or actor in SITES:
            raise ValueError("请选择合适的昵称和身份。")
        if (
            online
            and not self.db.execute("SELECT 1 FROM island_actors WHERE id=?", (actor,)).fetchone()
        ):
            # Pick a welcome spot only for newcomers. Restored characters keep their positions.
            occupied = self._destinations(actor, online)
            spawn = approach(spawn, spawn, 0.35, False, occupied)
        route = travel(spawn, spawn, False, at, 1)
        saved = self.db.execute(
            "INSERT INTO island_actors VALUES (?,?,?,?,?,'',0,0) "
            "ON CONFLICT(id) DO UPDATE SET name=excluded.name WHERE role=excluded.role",
            (actor, name.strip(), role, route.model_dump_json(), Backpack().model_dump_json()),
        )
        if not saved.rowcount:
            raise ValueError("不能改变已加入的身份。")

    def _actor(self, actor: str) -> Actor:
        row = self.db.execute(
            "SELECT name,role,route,activity,until_ms FROM island_actors WHERE id=?", (actor,)
        ).fetchone()
        if not row:
            raise ValueError("请先进入潮生岛。")
        return self._unpack(actor, *row)

    @staticmethod
    def _unpack(actor, name, role, route, activity, until) -> Actor:
        return Actor(
            id=actor,
            name=name,
            role=role,
            route=Route.model_validate_json(route),
            activity=activity,
            until=until,
        )

    def _site(self, site: str) -> tuple[int, Project | None]:
        row = self.db.execute(
            "SELECT ready,project FROM island_sites WHERE id=?", (site,)
        ).fetchone()
        if not row or site not in SITES:
            raise ValueError("没有这个地点。")
        return row[0], Project.model_validate_json(row[1]) if row[1] else None

    def project(self, site: str) -> Project:
        _, project = self._site(site)
        if not project:
            raise ValueError("这里没有建设用地。")
        return project

    def position(self, actor: str, at: int) -> Point:
        return self.route(actor).position(at)

    def route(self, actor: str) -> Route:
        return self._actor(actor).route

    def together(self, actor: str, other: str, at: int) -> bool:
        return self.position(actor, at).distance(self.position(other, at)) <= 4.4

    def pause(self, actor: str, at: int, duration: int) -> None:
        stop = Route.idle(at, self.position(actor, at))
        self.db.execute(
            "UPDATE island_actors SET route=?,pause_ms=?,activity=?,until_ms=? WHERE id=?",
            (
                stop.model_dump_json(),
                at + duration,
                "等候交谈" if duration else "",
                at + duration,
                actor,
            ),
        )

    def _destinations(self, actor: str, online: set[str]) -> tuple[Point, ...]:
        # Online sessions may include spectators who have not joined the island yet.
        return tuple(
            Route.model_validate_json(route).points[-1]
            for (route,) in self.db.execute(
                "SELECT route FROM island_actors WHERE id IN (SELECT value FROM json_each(?))",
                (json.dumps(sorted(online - {actor})),),
            )
        )

    def walk(self, actor: str, request: Walk, at: int, *, online: set[str] | None = None) -> Route:
        person = self._actor(actor)
        start = person.route.position(at)
        bridge = self.project("bridge").completed
        activity = "沿岸行走"
        speed = 4.4 if person.role == "human" else 2.7
        occupied = self._destinations(actor, online) if request.target and online else ()
        if request.heading:
            end = steer(start, request.heading, bridge, speed)
        elif request.stop:
            end = start
        elif request.target in SITES:
            site = SITES[request.target]
            if site.north and not bridge:
                raise ValueError("请先修好北湾栈桥。")
            end = approach(start, site.point, site.radius, bridge, occupied)
            activity = "前往" + site.name
        elif request.target:
            other = self._actor(request.target)
            if other.id == actor:
                raise ValueError("不能以自己为目的地。")
            destination = other.route.position(at)
            end = approach(start, destination, 0.65, bridge, (*occupied, destination))
            activity = "去见" + other.name
        else:
            end = Point(x=request.x, z=request.z)
        route = travel(start, end, bridge, at, speed)
        self.db.execute(
            "UPDATE island_actors SET route=?,activity=?,until_ms=? WHERE id=?",
            (route.model_dump_json(), activity if route.end > at else "", route.end, actor),
        )
        return route

    def sense(self, actor: str, at: int) -> Backpack:
        row = self.db.execute("SELECT pack FROM island_actors WHERE id=?", (actor,)).fetchone()
        if not row:
            raise ValueError("请先进入潮生岛。")
        return Backpack.model_validate_json(row[0])

    def _stores(self) -> Items:
        data = self.db.execute("SELECT stores FROM island_camp").fetchone()[0]
        return Items.model_validate_json(data)

    def provision(self, at: int) -> Items:
        """Once per voyage at most, with a floor on how quickly people use the supplies."""
        last = self.db.execute("SELECT consumed FROM island_camp").fetchone()[0]
        if at - last < 90_000:
            return Items()
        stores = self._stores()
        used = stores.portion(Items(wood=2, stone=1, berries=2))
        self.db.execute(
            "UPDATE island_camp SET stores=?,consumed=?", (stores.less(used).model_dump_json(), at)
        )
        return used

    def use(self, actor: str, request: Use, at: int) -> Change:
        ready, project = self._site(request.site)
        site = SITES[request.site]
        if not site.nearby(self.position(actor, at)):
            raise ValueError(f"请先走近{site.name}。")
        task = Work(self.sense(actor, at), self._stores(), project, ready)
        result, change = task.apply(site, request.verb, at)
        self.db.execute(
            "UPDATE island_sites SET ready=?,project=? WHERE id=?",
            (result.ready, result.project.model_dump_json() if result.project else None, site.id),
        )
        if task.stores != result.stores:
            self.db.execute("UPDATE island_camp SET stores=?", (result.stores.model_dump_json(),))
        stop = Route.idle(at, self.position(actor, at))
        self.db.execute(
            "UPDATE island_actors SET pack=?,route=?,activity=?,until_ms=? WHERE id=?",
            (result.pack.model_dump_json(), stop.model_dump_json(), change.text, at + 5000, actor),
        )
        self.db.execute(
            "INSERT INTO island_history(at,actor,site,text) VALUES(?,?,?,?)",
            (at, actor, site.id, change.text),
        )
        self.db.execute(
            "DELETE FROM island_history WHERE id<=(SELECT max(id)-64 FROM island_history)"
        )
        return change

    def scene(self, online: set[str], at: int) -> Scene:
        visible = [
            self._unpack(*row)
            for row in self.db.execute(
                "SELECT id,name,role,route,activity,until_ms FROM island_actors "
                "WHERE id IN (SELECT value FROM json_each(?)) ORDER BY id",
                (json.dumps(sorted(online)),),
            )
        ]
        ready = {}
        projects = {}
        for key in SITES:
            when, project = self._site(key)
            if project:
                projects[key] = project
            if SITES[key].material:
                ready[key] = when
        return Scene(
            now=at,
            sites=list(SITES.values()),
            trees=list(TREES),
            actors=visible,
            ready=ready,
            projects=projects,
            stores=self._stores(),
            facts=[
                Fact(id=i, at=t, actor=a, site=s, text=text)
                for i, t, a, s, text in self.db.execute(
                    "SELECT id,at,actor,site,text FROM island_history ORDER BY id DESC LIMIT 10"
                )
            ],
        )

    def perceive(self, actor: str, online: set[str], at: int) -> Perception:
        pack = self.sense(actor, at)
        pause = self.db.execute(
            "SELECT pause_ms FROM island_actors WHERE id=?", (actor,)
        ).fetchone()[0]
        return Perception(
            scene=self.scene(online | {actor}, at), self_id=actor, pack=pack, pause_until=pause
        )
