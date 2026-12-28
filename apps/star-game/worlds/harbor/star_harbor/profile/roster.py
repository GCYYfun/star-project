"""Bind verified device sessions and Directory controllers to the same island."""

from collections import defaultdict
from collections.abc import Callable
from secrets import token_hex
from typing import TYPE_CHECKING

from star_game import Scene, World, encounters
from star_gateway.directory import Authority
from star_link import direct
from star_world_protocol import RejectAction

from ..cast import POSITIONS

if TYPE_CHECKING:
    from ..society import Society


def _actor() -> str:
    return "actor-" + token_hex(12)


class Roster:
    def __init__(self, society: "Society"):
        self.app = society
        self.accounts = society.accounts
        self.directory: Authority | None = None
        self.world: World | None = None
        self._guests: dict[str, tuple[str, set[str]]] = {}
        self._departed: set[str] = set()
        self._residents = {key: _actor() for key in POSITIONS} if society.residents else {}

    def bind(self, authority: Authority, blocked: Callable[[str, str], bool]) -> None:
        self.directory = authority
        if not self.app.link_only:
            self.world = World(
                self.app.db,
                authority.resolve,
                island=self.app.port.island,
                harbor=self.app.port.place,
                guests=self.guest_ids,
                blocked=blocked,
            )

    def guests(self) -> dict[str, encounters.Body]:
        if self.app.link_only:
            return {}
        sessions = self.accounts.viewers("game")
        self._departed.intersection_update(sessions)
        owners = defaultdict(set)
        for peer, member in sessions.items():
            if peer not in self._departed and self.app.port.place.player(member.owner)[0]:
                owners[member.owner].add(peer)
        bodies = {}
        for key, sources in owners.items():
            prior = self._guests.get(key)
            # Multiple windows share one body. A later login after the last one left does not.
            actor = prior[0] if prior and prior[1] & sources else _actor()
            self._guests[key] = actor, sources
            for peer in sorted(sources):
                can_talk = peer in self.accounts.scene_clients
                modules = {"scene", "speech", "direct"} if can_talk else {"scene"}
                bodies[peer] = encounters.Body(key, actor, peer, frozenset(modules), True)
        for key in set(self._guests) - set(owners):
            del self._guests[key]
        for key, actor in self._residents.items():
            bodies[key] = encounters.Body(
                key, actor, key, frozenset({"scene"}), False, resident=True
            )
        return bodies

    def guest_ids(self) -> dict[str, str]:
        return {body.subject: body.actor_id for body in self.guests().values()}

    def bodies(self) -> dict[str, encounters.Body]:
        guests = self.guests()
        return guests | self.world.visitors() if self.world else guests

    def ids(self) -> dict[str, str]:
        # Legacy resident actions address a named service. Dynamic guests always use bodies.
        return {b.subject: b.subject if b.resident else b.actor_id for b in self.bodies().values()}

    def project(self, scene: Scene) -> Scene:
        ids = self.ids()
        return scene.model_copy(
            update={
                "actors": [
                    p.model_copy(update={"id": ids[p.id]}) for p in scene.actors if p.id in ids
                ],
                "facts": [
                    f.model_copy(update={"actor": ids[f.actor]})
                    for f in scene.facts
                    if f.actor in ids
                ],
            }
        )

    def enter(self, peer: str) -> None:
        self._departed.discard(peer)

    def leave(self, peer: str) -> None:
        body = self.bodies().get(peer)
        if not body:
            raise RejectAction("not_in_world")
        if body.binding and self.world:
            self.world.exit(body.binding, peer)
        else:
            self._departed.add(peer)
            self.guests()
        self.accounts.world_changed.set()

    def human(self, peer: str) -> direct.User:
        member = self.accounts.viewers().get(peer)
        device = self.accounts.consumers.get(peer)
        if not member or not device or member.role != "human":
            raise RejectAction("invalid_device")
        name = self.app.port.place.player(member.owner)[0] if not self.app.link_only else ""
        return direct.User(member.owner, name, False, peer, device)

    def controller(self, binding: str, peer: str) -> direct.User:
        if not self.directory:
            raise RejectAction("inactive_controller")
        actor = self.directory.resolve(binding, peer, "direct")
        return direct.User(actor.subject_id, actor.name, True, peer, actor.subject_id)

    def participant(self, peer: str) -> direct.User:
        body = self.bodies().get(peer)
        if not body or not body.private:
            raise RejectAction("not_in_world")
        return self.controller(body.binding, peer) if body.binding else self.human(peer)

    def online(self, key: str) -> bool:
        return any(m.owner == key for m in self.accounts.viewers().values()) or bool(
            self.directory and self.directory.online(key, "direct")
        )
