"""Compose AC Profile 1 from independent identity, island and private inbox services."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from functools import partial
from pathlib import Path
from typing import TYPE_CHECKING

from star_game import encounters
from star_gateway.directory import Authority, Provider, control, host
from star_link import direct
from star_world_protocol import Catalog, Event, Executor, RejectAction, Tool

from ..access import INBOX
from ..cast import WORLD
from .delivery import InboxExecutor, WorldExecutor
from .roster import Roster
from .speech import Speech

if TYPE_CHECKING:
    from ..society import Society


@dataclass(frozen=True, slots=True)
class ProfileOptions:
    admin: str = field(repr=False)
    port: int = 0
    residents: bool = True
    link_only: bool = False
    ttl: int = 120

    def __post_init__(self) -> None:
        control.validate_admin(self.admin)
        if not 0 <= self.port <= 65535 or not 1 <= self.ttl <= 3600:
            raise ValueError("Invalid AC control port or lease duration")


class Profile:
    def __init__(self, app: "Society", options: ProfileOptions):
        self.app = app
        self.options = options
        self.roster = Roster(app)
        self.control_port: int | None = None
        self.box = direct.Inbox(
            app.db,
            self._encounter,
            online=self.roster.online,
            notify=app.accounts.notify,
            on_revoke=self._end_pair,
        )
        self.speech: Speech | None = None
        if not app.link_only:
            room = encounters.Room(app.port.island, self.roster.bodies, self.box.blocked)
            self.speech = Speech(room, self.roster)

    def _end_pair(self, first: str, second: str) -> None:
        if self.speech:
            self.speech.room.end_pair(first, second)

    def _encounter(self, key: str) -> tuple[direct.User, direct.User] | None:
        if self.speech and (pair := self.speech.room.encounter(key)):
            try:
                return self.roster.participant(pair[0]), self.roster.participant(pair[1])
            except RejectAction:
                return None
        return None

    def _collect(self, groups: dict) -> None:
        if self.roster.world:
            self.roster.world.collect(groups)
        with self.app.db:
            if self.speech:
                self.speech.room.collect()
            self.box.collect()
        present = self.roster.ids()
        if present != self._present:
            self._present = present
            self.app.accounts.world_changed.set()

    def _world(self, binding: str) -> Executor:
        world = self.roster.world
        assert world and self.speech
        catalog = Catalog(
            [*world.tools(binding), *self.speech.tools()], self.speech.events(binding)
        )
        return WorldExecutor(
            catalog,
            self.app.db,
            partial(world.authorize, binding),
            self.app.accounts.world_changed.set,
        )

    def _inbox(self, binding: str) -> Executor:
        resolve = partial(self.roster.controller, binding)
        return InboxExecutor(Catalog(self.box.tools(resolve)), self.app.db, self.box, resolve)

    def _configure(self, authority: Authority) -> dict[str, Provider]:
        self.roster.bind(authority, self.box.blocked)
        self._present = {}
        if not self.speech:
            return {INBOX: Provider(self._inbox, collect=self._collect)}
        assert self.roster.world
        self.speech.provider = Provider(self._world, self.roster.world.membership, self._collect)
        return {WORLD: self.speech.provider, INBOX: Provider(self._inbox)}

    def human_executor(self, name: str, tools: list[Tool], events: list[Event]) -> Executor:
        if name == INBOX:
            resolve = self.roster.human
            catalog = Catalog([*tools, *self.box.tools(resolve)], events)
            return InboxExecutor(catalog, self.app.db, self.box, resolve)
        assert self.speech and name == WORLD

        def guard(peer: str, op: str) -> None:
            if op.startswith(("scene.", "talk.")) and peer not in self.app.accounts.scene_clients:
                raise RejectAction("invalid_device")

        catalog = Catalog([*tools, *self.speech.tools()], [*events, *self.speech.events(None)])
        return WorldExecutor(catalog, self.app.db, guard, self.app.accounts.world_changed.set)

    @asynccontextmanager
    async def serve(self, folder: Path) -> AsyncIterator[None]:
        routes = {"direct": INBOX}
        if self.speech:
            routes.update(scene=WORLD, speech=WORLD)
        async with host(
            folder / "ac" / "directory.db",
            self.options.admin,
            routes,
            self._configure,
            probe=self.speech.compatible if self.speech else None,
            control_port=self.options.port,
            ttl=self.options.ttl,
        ) as ports:
            self.control_port = ports["control"]
            try:
                yield
            finally:
                self.control_port = None
                self.roster.directory = None
                self.roster.world = None
