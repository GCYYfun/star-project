"""Serve one Star Game island across several bindings. Only World issues public body IDs."""

import secrets
import sqlite3
from collections.abc import Callable
from functools import partial
from typing import Protocol

from star_world_protocol import AuthorizedExecutor, Receipt, RejectAction, Tool, quic

from . import api
from .encounters import Body
from .island import SITES, Island
from .residents import Settlement, now_ms

OPERATIONS = (api.JOIN, api.SENSE, api.WALK, api.USE)


class Control(Protocol):
    subject_id: str
    name: str
    epoch: int


type Resolve = Callable[[str, str, str], Control]


class World:
    def __init__(
        self,
        db: sqlite3.Connection,
        resolve: Resolve,
        *,
        island: Island | None = None,
        harbor: Settlement | None = None,
        guests: Callable[[], dict[str, str]] = dict,
        blocked: Callable[[str, str], bool] = lambda _a, _b: False,
    ):
        self.db = db
        self.resolve = resolve
        self.island = island or Island(db)
        self.harbor = harbor or Settlement(db)
        self.guests = guests
        self.blocked = blocked
        db.execute(
            "CREATE TEMP TABLE visits (subject_id TEXT PRIMARY KEY, epoch INTEGER NOT NULL, "
            "binding TEXT NOT NULL, peer TEXT UNIQUE NOT NULL, actor TEXT UNIQUE NOT NULL)"
        )

    def _present(self, binding, peer):
        try:
            return self.resolve(binding, peer, "scene")
        except RejectAction:
            return None

    def membership(self, binding: str) -> quic.Membership:
        def changed(peer, entered):
            if not entered:
                with self.db:
                    self.exit(binding, peer)

        return quic.Membership(
            "Call world.join using your approved name.",
            allow=lambda peer: self._present(binding, peer) is not None,
            on_change=changed,
        )

    def exit(self, binding: str, peer: str) -> None:
        self.db.execute("DELETE FROM visits WHERE peer=? AND binding=?", (peer, binding))

    def visitors(self) -> dict[str, Body]:
        """Private registry. The game projects only temporary actor IDs to participants."""
        visible = {}
        for subject, epoch, binding, peer, actor in self.db.execute(
            "SELECT subject_id,epoch,binding,peer,actor FROM visits"
        ):
            control = self._present(binding, peer)
            if control and control.epoch == epoch and control.subject_id == subject:
                # A v1 resolver supplied only subject, name and epoch. It still
                # authorizes world actions itself and never implies new powers.
                modules = frozenset(getattr(control, "modules", ("scene",)))
                scopes = getattr(control, "scopes", ())
                visible[peer] = Body(
                    subject, actor, peer, modules, "walk" in scopes, binding=binding
                )
        return visible

    def _actors(self) -> dict[str, str]:
        return self.guests() | {body.subject: body.actor_id for body in self.visitors().values()}

    def collect(self, memberships: dict[str, quic.Membership]):
        for binding, group in memberships.items():
            for peer in tuple(group.members):
                if not self._present(binding, peer):
                    group.change(peer, "leave")
        visible = self._actors()
        with self.db:
            for row in self.db.execute("SELECT subject_id FROM visits").fetchall():
                if row[0] not in visible:
                    self.db.execute("DELETE FROM visits WHERE subject_id=?", (row[0],))

    def _join(self, binding: str, peer: str, control: Control, name: str):
        if control.name != name:
            raise RejectAction("unapproved_name")
        self.island.join(control.subject_id, name, "agent", now_ms(), online=set(self._actors()))
        self.db.execute(
            "INSERT INTO visits VALUES (?,?,?,?,?) ON CONFLICT(subject_id) DO UPDATE SET "
            "epoch=excluded.epoch,binding=excluded.binding,peer=excluded.peer,actor=excluded.actor "
            "WHERE visits.epoch <> excluded.epoch",
            (control.subject_id, control.epoch, binding, peer, "actor-" + secrets.token_hex(12)),
        )
        return Receipt(text="joined")

    def _sense(self, subject: str):
        actors = self._actors()
        result = self.island.perceive(subject, set(actors), now_ms())
        scene = result.scene
        projected = scene.model_copy(
            update={
                "actors": [
                    item.model_copy(update={"id": actors[item.id]}) for item in scene.actors
                ],
                "facts": [
                    fact.model_copy(update={"actor": actors[fact.actor]})
                    for fact in scene.facts
                    if fact.actor in actors
                ],
            }
        )
        return api.Reading(
            scene=projected,
            self_id=actors[subject],
            pack=result.pack,
            pause_until=result.pause_until,
            day=self.harbor.day,
            lit=self.harbor.lit,
        )

    def _walk(self, subject, walk):
        actors = self._actors()
        if walk.target and walk.target not in SITES:
            destination = {actor: key for key, actor in actors.items()}.get(walk.target)
            if destination is None:
                raise RejectAction("unknown_actor")
            if self.blocked(subject, destination):
                raise RejectAction("approach_forbidden")
            walk = walk.model_copy(update={"target": destination})
        route = self.island.walk(subject, walk, now_ms(), online=set(actors))
        return api.Motion(text="walking", route=route)

    def authorize(self, binding: str, peer: str, name: str) -> Control:
        scope = {api.WALK.name: "walk", api.USE.name: "use"}.get(name, "scene")
        control = self.resolve(binding, peer, scope)
        if (
            name != api.JOIN.name
            and not self.db.execute(
                "SELECT 1 FROM visits WHERE subject_id=? AND epoch=? AND binding=? AND peer=?",
                (control.subject_id, control.epoch, binding, peer),
            ).fetchone()
        ):
            raise RejectAction("not_in_world")
        return control

    def tools(self, binding: str) -> list[Tool]:
        def execute(ctx, request):
            control = self.authorize(binding, ctx.sender, ctx.name)
            try:
                if ctx.name == api.JOIN.name:
                    return self._join(binding, ctx.sender, control, request.name)
                if ctx.name == api.SENSE.name:
                    return self._sense(control.subject_id)
                if ctx.name == api.WALK.name:
                    return self._walk(control.subject_id, request)
                if ctx.name == api.USE.name:
                    return self.island.use(control.subject_id, request, now_ms())
            except ValueError as exc:
                raise RejectAction(str(exc)) from None
            raise RejectAction("unknown_operation")

        return [op.bind(execute, atomic=True) for op in OPERATIONS]

    def executor(self, binding: str) -> AuthorizedExecutor:
        return AuthorizedExecutor(self.db, self.tools(binding), partial(self.authorize, binding))
