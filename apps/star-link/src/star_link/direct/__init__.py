"""Portable AC inbox. The host supplies authentication, World proofs and an invalidation hint."""

import sqlite3
import time
from collections.abc import Callable

from star_world_protocol import Action, RejectAction, Tool

from . import api
from .feed import Feed
from .relations import Encounter, Relations, User
from .storage import initialize
from .timeline import Timeline

__all__ = ["Inbox", "User", "api"]


class Inbox:
    """All mutations are synchronous and use the caller's transaction."""

    def __init__(
        self,
        db: sqlite3.Connection,
        encounter: Encounter,
        *,
        online: Callable[[str], bool] = lambda _: False,
        notify: Callable[[str], None] = lambda _: None,
        on_revoke: Callable[[str, str], None] = lambda _a, _b: None,
        clock: Callable[[], int] = lambda: time.time_ns() // 1_000_000,
    ):
        initialize(db)
        rights = self.relations = Relations(db, encounter, notify, on_revoke)
        timeline = Timeline(rights, clock)
        feed = self._feed = Feed(rights, online)
        self.open = rights.open
        self.decide = rights.decide
        self.grant = rights.grant
        self.blocked = rights.blocked
        self.collect = rights.collect
        self.append = timeline.append
        self.history = timeline.history
        self.lookup = timeline.lookup
        self.read = timeline.read
        self.contacts = feed.contacts
        self.sync = feed.sync
        self.ack = feed.ack

    def tools(self, resolve: Callable[[str], User]) -> list[Tool]:
        def bind(op, handler, *, write=False):
            def execute(ctx: Action, request):
                return handler(resolve(ctx.sender), request)

            return op.bind(execute, atomic=write)

        return [
            bind(api.OPEN, self.open, write=True),
            bind(api.DECIDE, self.decide, write=True),
            bind(api.GRANT, self.grant, write=True),
            bind(api.LIST, self.contacts),
            bind(api.APPEND, self.append, write=True),
            bind(api.LOOKUP, self.lookup),
            bind(api.HISTORY, self.history),
            bind(api.READ, self.read, write=True),
            bind(api.SYNC, self.sync),
            bind(api.ACK, self.ack, write=True),
        ]

    def authorize_read(self, who: User, name: str, params: dict, data: dict) -> None:
        """Recheck read permissions for cached SWP outcomes as well as first delivery."""
        if name == api.HISTORY.name:
            self.relations.require(who, params["thread_id"], params["revision"], reading=True)
        elif name == api.APPEND.name:
            self.relations.require(who, params["thread_id"], params["revision"], writing=True)
        elif name == api.OPEN.name:
            self.relations.require(who, data["thread_id"], data["revision"], writing=True)
        elif name == api.LOOKUP.name:
            current = self.lookup(who, api.Lookup(**params)).model_dump()
            if current != data:
                raise RejectAction("access_denied")
        elif name == api.LIST.name:
            for item in data["items"]:
                self.relations.require(who, item["thread_id"], item["revision"])
        elif name == api.SYNC.name:
            self._feed.authorize_page(who, api.Changes.model_validate(data))
