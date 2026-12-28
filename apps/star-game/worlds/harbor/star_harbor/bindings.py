"""Peer lifecycles and publications. The composition root never bypasses the router."""

import asyncio

from star_game import HarborView
from star_link import Changed
from star_world_protocol import (
    Backoff,
    Connector,
    Credential,
    Interaction,
    Invalid,
    RemoteError,
    Router,
    SWPClient,
    quic,
    version,
)

from .access import INBOX, Deployment
from .cast import ASSISTANT, FERRYMAN, KEEPER, WORLD
from .contracts import build_executor, subscriptions


class Projections:
    """At most one in-flight and one newer snapshot per (subscriber, topic).

    Snapshots replace each other. Durable commands always use the Agenda outbox.
    """

    def __init__(self, client: Interaction, tasks: asyncio.TaskGroup):
        self.client = client
        self.tasks = tasks
        self.busy: set[tuple[str, str, str]] = set()
        self.latest: dict[tuple[str, str, str], dict] = {}

    def offer(self, peer: str, name: str, revision: str, data: dict):
        topic = (peer, name, revision)
        self.latest[topic] = data
        if topic not in self.busy:
            self.busy.add(topic)
            self.tasks.create_task(self._write(topic))

    async def _write(self, topic):
        try:
            while (update := self.latest.pop(topic, None)) is not None:
                try:
                    await self.client.emit_event(*topic, update)
                except (Invalid, ConnectionError, TimeoutError, RemoteError):
                    # Clients may opt out of events, disconnect or rejoin mid-query.
                    # A new subscriber always reads an authoritative projection.
                    continue
        finally:
            self.busy.discard(topic)


class Peers:
    def __init__(self, society, external: Deployment):
        self.society = society
        accounts = self.accounts = society.accounts
        accounts.members.update(external.members)
        accounts.subscriptions = subscriptions()
        routes = {
            WORLD: {KEEPER, FERRYMAN},
            KEEPER: {WORLD, ASSISTANT, FERRYMAN},
            FERRYMAN: {WORLD, KEEPER},
            ASSISTANT: {KEEPER},
            INBOX: set(),
        }
        routes = {
            key: targets & society.tokens.keys()
            for key, targets in routes.items()
            if key in society.tokens
        }
        for spec in external.credentials:
            for target in spec.targets:
                if target in routes and spec.identity in external.members:
                    routes[target].add(spec.identity)
        internal = [
            Credential(key, society.tokens[key], frozenset(dest)) for key, dest in routes.items()
        ]

        def permits(source, target):
            if source.identity in routes and target.identity.startswith(("link.", "game.")):
                return target.identity in accounts.members and source.identity in target.targets
            return target.identity in source.targets

        self.quic_ids = external.quic
        self.quic_target: quic.Target | None = None
        self.quic_encoding = quic.Encoding.JSON
        self.fast_clients = {}
        self.membership = quic.Membership(
            "星港 · 调用 world.join 选择昵称，world.observe 查看当前世界。",
            allow=lambda key: key in accounts.members and accounts.members[key].channel == "game",
            on_change=accounts.presence,
        )

        def presence(key, online):
            if key not in self.quic_ids:
                return
            if not online:
                self.membership.change(key, "leave")
            if (member := accounts.members.get(key)) and member.channel == "link":
                accounts.presence(key, online)

        self.quic_router = Router(
            [*internal, *(c for c in external.credentials if c.identity in external.quic)],
            presence=presence,
        )
        self.router = Router(
            [*internal, *(c for c in external.credentials if c.identity not in external.quic)],
            authenticate=accounts.authenticate,
            permits=permits,
            presence=accounts.presence,
        )
        self.executors = {actor: build_executor(society, actor) for actor in routes}
        self.clients = {}
        self.ready = asyncio.Event()
        self.unavailable = asyncio.Event()
        self.unavailable.set()

    def _update_readiness(self):
        websocket = self.clients.keys() == self.executors.keys()
        quic_complete = (
            self.quic_target is None or self.fast_clients.keys() == self.executors.keys()
        )
        if websocket and quic_complete:
            self.unavailable.clear()
            self.ready.set()
        else:
            self.ready.clear()
            self.unavailable.set()

    async def publish(self, actor, client, *, activity=False):
        accounts = self.accounts
        world = actor == WORLD
        trigger = (
            accounts.activity_changed
            if activity
            else accounts.world_changed
            if world
            else accounts.refresh
        )
        if world:
            trigger.set()
        async with asyncio.TaskGroup() as tasks:
            publisher = Projections(client, tasks)
            secondary = None
            while True:
                await trigger.wait()
                trigger.clear()
                if world:
                    listeners = list(accounts.viewers("game"))
                    if not listeners:
                        continue
                    island = self.society.island
                    bodies = (
                        HarborView(**self.society.snapshot()),
                        island.scene(),
                    )
                elif activity:
                    listeners = list(accounts.viewers())
                    if not listeners:
                        continue
                    bodies = (self.society.views.activity(),)
                else:
                    listeners = [
                        key for key, m in accounts.viewers().items() if m.owner in accounts.changed
                    ]
                    accounts.changed.clear()
                    bodies = (Changed(),)
                for body in bodies:
                    name, rev = version(body.kind)
                    data = body.model_dump(mode="json")
                    for peer in listeners:
                        if peer not in self.quic_ids:
                            publisher.offer(peer, name, rev, data)
                        elif fast := self.fast_clients.get(actor):
                            if secondary is None or secondary.client is not fast:
                                secondary = Projections(fast, tasks)
                            secondary.offer(peer, name, rev, data)

    async def serve_quic(self, actor):
        """Expose the same ledger on QUIC without starting a second game loop."""
        target = self.quic_target
        if target is None:
            return

        def connect():
            return quic.Client(
                target,
                encoding=self.quic_encoding,
                identity=actor,
                token=self.society.tokens[actor],
                role="world" if actor == WORLD else "service" if actor == INBOX else "agent",
                membership=self.membership if actor == WORLD else None,
                executor=self.executors[actor],
            )

        async def provide(peer):
            self.fast_clients[actor] = peer
            self._update_readiness()
            try:
                await peer.wait_closed()
            finally:
                self.fast_clients.pop(actor, None)
                self._update_readiness()
                if actor == WORLD:
                    for member in list(self.membership.members):
                        self.membership.change(member, "leave")

        await Connector(connect, backoff=Backoff(retries=None)).run(provide)

    async def serve(self, actor, url):
        def connect():
            return SWPClient(
                url,
                identity=actor,
                token=self.society.tokens[actor],
                executor=self.executors[actor],
                max_pending=256,
            )

        async def provide(peer):
            self.clients[actor] = peer
            self._update_readiness()
            try:
                async with asyncio.TaskGroup() as group:
                    if actor in (WORLD, INBOX):
                        group.create_task(self.publish(actor, peer))
                    if actor == INBOX and not self.society.link_only:
                        group.create_task(self.publish(actor, peer, activity=True))
                    elif actor != INBOX and self.society.residents:
                        group.create_task(self._run_agenda(actor, peer))
                    await peer.wait_closed()
            finally:
                self.clients.pop(actor, None)
                self._update_readiness()

        await Connector(connect, backoff=Backoff(retries=None)).run(provide)

    async def _run_agenda(self, actor, peer):
        society = self.society
        runner = society.inhabitants.minds.get(actor) or society.agendas[actor]
        plan = (
            society.signals.world_plan
            if actor == WORLD
            else lambda job: society.signals.plan(actor, job)
        )
        await runner.run(peer, plan=plan, on_failure=society.chats.delivery_failed)
