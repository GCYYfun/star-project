"""Publish one World to AC listeners and the browser without bridging transport identities."""

import asyncio
from typing import TYPE_CHECKING

from star_game import encounters
from star_world_protocol import Event, Invalid, Packet, Receipt, RejectAction, RemoteError, Tool

from ..cast import WORLD
from .roster import Roster

if TYPE_CHECKING:
    from star_gateway.directory import Provider


api = encounters.api


class Speech:
    def __init__(self, room: encounters.Room, roster: Roster):
        self.room = room
        self.roster = roster
        self.provider: Provider | None = None

    async def compatible(self, binding: str, peer: str) -> bool:
        if not self.provider:
            return False
        client = self.provider.clients[binding]
        try:
            async with asyncio.timeout(3):
                for topic, direction in ((api.SAY, "emits"), (api.HEARD, "accepts")):
                    contract = await client.get_capability(
                        peer, "event", topic.name, topic.revision, direction=direction
                    )
                    if contract.get("schema") != topic.spec(direction)["schema"]:
                        return False
        except (Invalid, RemoteError, ConnectionError, TimeoutError):
            return False
        return True

    def tools(self) -> list[Tool]:
        def approach(ctx, req):
            trip = self.room.approach(ctx.sender, req)
            body = self.roster.bodies()[ctx.sender]
            if not body.binding:
                self.roster.app.island.meetings.cancel(body.subject)
            self.roster.accounts.world_changed.set()
            return trip

        def leave(ctx, _):
            self.roster.leave(ctx.sender)
            return Receipt(text="left")

        return [
            api.READ.bind(lambda c, _: self.room.read(c.sender)),
            api.APPROACH.bind(approach, atomic=True),
            api.FILTER.bind(lambda c, r: self.room.filter(c.sender, r), atomic=True),
            api.EXIT.bind(leave, atomic=True),
            api.OPEN.bind(lambda c, r: self.room.open(c.sender, r), atomic=True),
            api.DECIDE.bind(lambda c, r: self.room.decide(c.sender, r), atomic=True),
            api.LEAVE.bind(lambda c, r: self.room.leave(c.sender, r), atomic=True),
            api.STATE.bind(lambda c, _: self.room.state(c.sender)),
        ]

    def events(self, binding: str | None) -> list[Event]:
        async def say(packet: Packet, req: api.Say) -> None:
            bodies = self.roster.bodies()
            source = bodies.get(packet.sender)
            if not source or source.binding != binding:
                return
            try:
                delivery = self.room.say(packet.sender, req)
            except RejectAction:
                # Local speech is best-effort. Never turn a declined event into an action.
                return
            async with asyncio.TaskGroup() as group:
                for peer in delivery.audience:
                    group.create_task(
                        self._send(delivery, bodies[peer], packet.content["event_id"])
                    )

        return [api.SAY.accepts(say), api.HEARD.emits()]

    async def _send(self, delivery: encounters.Delivery, body: encounters.Body, ref: str) -> None:
        if body.binding:
            client = self.provider.clients.get(body.binding) if self.provider else None
        else:
            client = self.roster.app.peers.clients.get(WORLD)
        if not client:
            return
        try:
            async with asyncio.timeout(2):
                await client.discover(
                    body.peer, "event", api.HEARD.name, api.HEARD.revision, "accepts"
                )
                # Discovery may suspend while someone walks away, blocks or disconnects.
                if self.room.can_hear(delivery, body.peer):
                    await api.HEARD.emit(client, body.peer, delivery.heard, refs=[ref])
        except (Invalid, RemoteError, ConnectionError, TimeoutError):
            return
