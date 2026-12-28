"""Observer-relative scene projection. Storage IDs and connection addresses stay local."""

from collections.abc import Callable
from dataclasses import dataclass
from secrets import token_hex

from star_world_protocol import Receipt, RejectAction

from ..island import Island, Route, Walk
from . import api

AUDIBLE = 8.0


@dataclass(frozen=True, slots=True)
class Body:
    subject: str
    actor_id: str
    peer: str
    modules: frozenset[str]
    walk: bool
    resident: bool = False
    binding: str | None = None

    @property
    def private(self) -> bool:
        return {"speech", "direct"} <= self.modules


type Roster = Callable[[], dict[str, Body]]
type Blocked = Callable[[str, str], bool]


class Scene:
    def __init__(self, island: Island, roster: Roster, blocked: Blocked, clock: Callable[[], int]):
        self.island = island
        self.roster = roster
        self.blocked = blocked
        self.clock = clock
        self._settled: dict[str, api.Visit] = {}
        self.db = island.db
        self.db.executescript("""
            CREATE TEMP TABLE approaches (
                peer TEXT PRIMARY KEY, actor TEXT NOT NULL, target TEXT NOT NULL,
                ticket TEXT NOT NULL, route TEXT NOT NULL
            );
            CREATE TEMP TABLE filters (
                actor TEXT NOT NULL, other TEXT NOT NULL, policy TEXT NOT NULL,
                PRIMARY KEY(actor,other)
            );
        """)

    @staticmethod
    def current(bodies: dict[str, Body], peer: str) -> Body:
        if body := bodies.get(peer):
            return body
        raise RejectAction("not_in_world")

    @staticmethod
    def _representatives(bodies: dict[str, Body]) -> dict[str, Body]:
        # A read-only tab shares a body with the game. Route invitations to a capable
        # tab, using the same stable choice for discovery and the actual operation.
        def priority(body: Body) -> tuple[bool, bool, str]:
            return body.private, "speech" in body.modules, body.peer

        selected: dict[str, Body] = {}
        for body in bodies.values():
            current = selected.get(body.subject)
            if current is None or priority(body) > priority(current):
                selected[body.subject] = body
        return selected

    @classmethod
    def target(cls, bodies: dict[str, Body], source: Body, actor: str | None) -> Body:
        for body in cls._representatives(bodies).values():
            if body.actor_id == actor and body.subject != source.subject:
                return body
        raise RejectAction("unknown_actor")

    def policy(self, me: Body, other: Body) -> api.Policy:
        row = self.db.execute(
            "SELECT policy FROM filters WHERE actor=? AND other=?", (me.actor_id, other.actor_id)
        ).fetchone()
        return row[0] if row else "default"

    def filter(self, peer: str, req: api.Filter) -> Receipt:
        bodies = self.roster()
        me = self.current(bodies, peer)
        other = self.target(bodies, me, req.actor_id)
        self.db.execute(
            "INSERT OR REPLACE INTO filters VALUES (?,?,?)",
            (me.actor_id, other.actor_id, req.policy),
        )
        return Receipt(text="updated")

    def audible(self, source: Body, listener: Body, now: int) -> bool:
        if "speech" not in source.modules or "speech" not in listener.modules:
            return False
        if source.subject == listener.subject:
            return True
        if (
            self.blocked(source.subject, listener.subject)
            or self.policy(listener, source) == "mute"
        ):
            return False
        return (
            self.island.position(source.subject, now).distance(
                self.island.position(listener.subject, now)
            )
            <= AUDIBLE
        )

    def pair_allowed(self, source: Body, target: Body, now: int) -> bool:
        return (
            source.private
            and target.private
            and not self.blocked(source.subject, target.subject)
            and self.policy(target, source) != "decline"
            and self.island.together(source.subject, target.subject, now)
        )

    def approach(self, peer: str, req: api.Approach) -> api.Itinerary:
        bodies = self.roster()
        source = self.current(bodies, peer)
        target = self.target(bodies, source, req.actor_id)
        if not source.walk or self.blocked(source.subject, target.subject):
            raise RejectAction("approach_forbidden")
        try:
            route = self.island.walk(
                source.subject,
                Walk(target=target.subject),
                self.clock(),
                online={p.subject for p in bodies.values()},
            )
        except ValueError as exc:
            raise RejectAction(str(exc)) from None
        ticket = "trip-" + token_hex(12)
        self.db.execute(
            "INSERT OR REPLACE INTO approaches VALUES (?,?,?,?,?)",
            (peer, source.actor_id, req.actor_id, ticket, route.model_dump_json()),
        )
        return api.Itinerary(ticket=ticket, route=route)

    def _visit(
        self, me: Body, bodies: dict[str, Body], current: Route, now: int
    ) -> api.Visit | None:
        row = self.db.execute(
            "SELECT target,ticket,route FROM approaches WHERE peer=? AND actor=?",
            (me.peer, me.actor_id),
        ).fetchone()
        if not row:
            return None
        actor, ticket, plan = row
        # Misses and cancellations are terminal. An arrival still requires the
        # original body to be present, close and reachable on each observation.
        previous = self._settled.get(me.peer)
        if previous and previous.ticket == ticket:
            return previous
        route = Route.model_validate_json(plan)
        other = next((p for p in bodies.values() if p.actor_id == actor), None)
        if current != route:
            state = "cancelled"
        elif not other or self.blocked(me.subject, other.subject):
            state = "missed"
        elif now < route.end:
            state = "travelling"
        elif self.island.together(me.subject, other.subject, route.end) and self.island.together(
            me.subject, other.subject, now
        ):
            state = "arrived"
        else:
            state = "missed"
        result = api.Visit(ticket=ticket, route=route, actor_id=actor, state=state)
        if state in {"cancelled", "missed"}:
            self._settled[me.peer] = result
        return result

    def read(self, peer: str) -> api.View:
        bodies = self.roster()
        me = self.current(bodies, peer)
        now = self.clock()
        by_subject = self._representatives(bodies)
        scene = self.island.scene(set(by_subject), now)
        actors = []
        visit = None
        for actor in scene.actors:
            body = by_subject[actor.id]
            actions = []
            if actor.id == me.subject:
                visit = self._visit(me, bodies, actor.route, now)
            elif not self.blocked(me.subject, actor.id):
                if me.walk:
                    actions.append("approach")
                if "speech" in me.modules and "speech" in body.modules:
                    actions.append("filter")
                    if self.audible(me, body, now):
                        actions.append("nearby")
                if self.pair_allowed(me, body, now):
                    actions.append("invite")
            actors.append(
                api.Participant(
                    actor_id=body.actor_id,
                    name=actor.name,
                    role=actor.role,
                    route=actor.route,
                    appearance="resident"
                    if body.resident
                    else "traveler"
                    if actor.role == "agent"
                    else "player",
                    actions=actions,
                    policy=self.policy(me, body),
                )
            )
        return api.View(
            world_id="tides", self_actor_id=me.actor_id, version=now, actors=actors, visit=visit
        )

    def collect(self, bodies: dict[str, Body]) -> None:
        alive = {body.actor_id for body in bodies.values()}
        for actor, target in self.db.execute("SELECT actor,other FROM filters").fetchall():
            if actor not in alive or target not in alive:
                self.db.execute("DELETE FROM filters WHERE actor=? AND other=?", (actor, target))
        for peer, actor, ticket in self.db.execute(
            "SELECT peer,actor,ticket FROM approaches"
        ).fetchall():
            if peer not in bodies or bodies[peer].actor_id != actor:
                self.db.execute("DELETE FROM approaches WHERE peer=?", (peer,))
                self._settled.pop(peer, None)
            elif peer not in self._settled or self._settled[peer].ticket != ticket:
                me = bodies[peer]
                self._visit(me, bodies, self.island.route(me.subject), self.clock())
