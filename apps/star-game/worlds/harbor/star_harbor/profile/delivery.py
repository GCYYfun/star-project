"""Protect cached outcomes with the same actor and relationship rules as live calls."""

import sqlite3
from collections.abc import Callable

from star_link import direct
from star_world_protocol import Catalog, Executor, Invalid, Packet, RejectAction

type Check = Callable[[str, str], object]


class WorldExecutor(Executor):
    def __init__(
        self, catalog: Catalog, db: sqlite3.Connection, check: Check, changed: Callable[[], None]
    ):
        super().__init__(catalog, db, max_records=4096)
        self.check = check
        self.changed = changed

    async def run(self, p: Packet, publish, *, validate=None) -> None:
        name = p.content["name"]
        try:
            self.check(p.sender, name)
        except RejectAction as exc:
            raise Invalid(str(exc)) from None

        async def deliver(result):
            if result["status"] == "completed" and name in {
                "world.join",
                "world.walk",
                "world.use",
                "scene.exit",
            }:
                self.changed()
            await publish(result)

        await super().run(p, deliver, validate=validate)


class InboxExecutor(Executor):
    def __init__(
        self,
        catalog: Catalog,
        db: sqlite3.Connection,
        inbox: direct.Inbox,
        resolve: Callable[[str], direct.User],
    ):
        super().__init__(catalog, db, max_records=4096)
        self.inbox = inbox
        self.resolve = resolve

    async def run(self, p: Packet, publish, *, validate=None) -> None:
        name = p.content["name"]
        if name not in {op.name for op in direct.api.OPERATIONS}:
            return await super().run(p, publish, validate=validate)
        try:
            self.resolve(p.sender)
        except RejectAction as exc:
            raise Invalid(str(exc)) from None

        async def deliver(result):
            if result["status"] == "completed":
                try:
                    current = self.resolve(p.sender)
                    self.inbox.authorize_read(current, name, p.content["params"], result["data"])
                except RejectAction as exc:
                    # This delivery is forbidden. Do not forge a new action terminal.
                    raise Invalid(str(exc)) from None
            await publish(result)

        # Executor compares the envelope before publishing either an in-memory
        # result or a durable mutation receipt. Never interpret conflicting params.
        await super().run(p, deliver, validate=validate)
