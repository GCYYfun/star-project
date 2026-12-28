"""High-level Interaction SDK over authenticated QUIC."""

import asyncio
from collections.abc import Callable
from dataclasses import replace

from ..interaction.codec import WATCH_VERSION, Packet, require, uid
from ..interaction.peer import Interaction
from . import messages
from .channel import Channel
from .encoding import Binding, Encoding
from .framing import Kind, frame, read_frame
from .pb1 import ProtobufTypes
from .requests import Replies
from .tls import Target


class Membership:
    """World-owned participation. Joining and leaving are idempotent."""

    def __init__(
        self,
        introduction: str,
        allow: Callable[[str], bool] | None = None,
        *,
        on_change: Callable[[str, bool], None] | None = None,
    ):
        self.introduction = introduction
        self.allow = allow
        self.on_change = on_change
        self.members: set[str] = set()

    def change(self, identity, method):
        require(method in ("join", "leave"), "unsupported_operation")
        if method == "leave":
            if identity in self.members:
                self.members.remove(identity)
                if self.on_change:
                    self.on_change(identity, False)
            return {}
        require(not self.allow or self.allow(identity), "forbidden")
        if identity not in self.members:
            self.members.add(identity)
            if self.on_change:
                self.on_change(identity, True)
        return {"introduction": self.introduction}


class Client(Interaction):
    def __init__(
        self,
        target: Target,
        *,
        identity: str,
        token: str,
        encoding: Encoding = Encoding.JSON,
        types: ProtobufTypes | None = None,
        role: str = "agent",
        router="router",
        membership: Membership | None = None,
        tools=(),
        events=(),
        timeout=8,
        db=None,
        executor=None,
        max_pending=64,
        max_handlers=16,
        capability_watch: bool = False,
    ):
        if Encoding(encoding) is Encoding.PROTOBUF and types is None:
            # An empty registry still verifies output and update references
            # before an action with side effects can leave this client.
            types = ProtobufTypes()
        self.binding = Binding(encoding, types=types)
        super().__init__(
            identity=identity,
            _native=self.binding.encoding is Encoding.PROTOBUF,
            router=router,
            tools=tools,
            events=events,
            timeout=timeout,
            db=db,
            executor=executor,
            max_pending=max_pending,
            max_handlers=max_handlers,
        )
        self.info = {"type": role}
        self.membership = membership
        self._active = {}
        for kind, name, revision, direction in self.catalog.bindings:
            key = (kind, name, direction)
            require(key not in self._active, "ambiguous_revision")
            self._active[key] = revision
        if self.catalog.has_native:
            require(
                types is not None
                and all(types.ready(entry.spec) for entry in self.catalog.bindings.values()),
                "missing_descriptor",
            )
        self._responses = Replies(self.binding)
        hello = messages.query(
            identity,
            router,
            "system",
            "connect",
            {
                "versions": [WATCH_VERSION, "0.4"] if capability_watch else ["0.4"],
                "token": token,
                "client": self.info,
            },
        )
        self._channel = Channel(
            target, self.binding, hello, self._incoming, self.dispatch, self.disconnected, timeout
        )

    async def __aenter__(self):
        await self._channel.__aenter__()
        self.watch_enabled = self._channel.watch_enabled
        return self

    async def __aexit__(self, *args):
        try:
            await self.shutdown()
        finally:
            await self._channel.__aexit__(*args)

    async def join(self, world: str, *, request_id=None):
        output = await self._channel.request(
            world, "system", "join", {"client": self.info}, request_id
        )
        require(
            set(output) == {"introduction"} and isinstance(output["introduction"], str),
            "invalid_join",
        )
        return output["introduction"]

    async def leave(self, world: str, *, request_id=None):
        require(
            await self._channel.request(world, "system", "leave", {}, request_id) == {},
            "invalid_leave",
        )
        self._watches.forget(world)

    async def _query(self, peer, selection):
        output = await super()._query(peer, selection)
        if selection and output.get("descriptors"):
            require(self.binding.types is not None, "descriptor_not_trusted")
            self.binding.types.learn(peer, output)
        return output

    async def discover(self, peer, kind, name, revision, direction=None):
        # Listing exposes type references. Only an exact get can carry artifacts.
        if types := self.binding.types:
            cached = self._known.find(peer, kind, name, revision, direction)
            if cached and not types.ready(cached):
                spec = await self.get_capability(peer, kind, name, revision, direction=direction)
            else:
                spec = await super().discover(peer, kind, name, revision, direction)
            require(types.ready(spec), "missing_descriptor")
            return spec
        return await super().discover(peer, kind, name, revision, direction)

    async def send(self, p: Packet):
        require(p.sender == self.identity)
        if p.family == "capability" and p.verb == "changed":
            require(self.watch_enabled, "unsupported_operation")
            messages.delivery(p, native=self.binding.encoding is Encoding.PROTOBUF)
            self._channel.conn.deliver(self.binding.encode(p))
        elif p.family == "capability":
            await self.dispatch(await self._channel.exchange(p))
        else:
            require(p.family == "message")
            spec = None
            if p.verb == "action":
                call = self._calls.get((p.recipient, p.content["action_id"]))
                require(call, "unknown_action")
                spec = call.spec
            if p.verb == "event":
                c = p.content
                spec = self.catalog.binding("event", c["name"], c["revision"], "emits").spec
            self._channel.conn.deliver(self._encode_delivery(p, spec, verify=True))

    def _encode_delivery(self, packet, spec, *, verify):
        raw = self.binding.encode(packet, spec=spec)
        # A legal JSON tree can exceed the Protobuf wire budget. Enforce the
        # receiver's limits across the envelope and the selected business type.
        if verify and self.binding.encoding is Encoding.PROTOBUF:
            self.binding.resolve(self.binding.decode(raw), spec)
        return raw

    def _encode_outcome(self, action, item, *, verify=False):
        spec = None
        if item["status"] in ("running", "completed"):
            c = action.content
            spec = self.catalog.binding("tool", c["name"], c["revision"]).spec
        packet = self.packet(action.sender, "message", "outcome", item)
        return self._encode_delivery(packet, spec, verify=verify)

    def _validate_outcome(self, action, item):
        self._encode_outcome(action, item, verify=True)

    async def _send_outcome(self, action, item):
        self._channel.conn.deliver(self._encode_outcome(action, item))

    async def _decline(self, p, code):
        # SWP 0.4 has no delivery_error. A conflicting action must not mint a second terminal.
        if p.verb == "action" and code not in ("action_conflict", "resource_limit"):
            item = {
                "outcome_id": uid(),
                "refs": [p.content["action_id"]],
                "status": "rejected",
                "sequence": 0,
                "data": {"text": code},
            }
            await self.send(self.packet(p.sender, "message", "outcome", item))

    def _answer(self, request: Packet):
        require(request.recipient == self.identity)
        method, _ = messages.request(request, Kind.EXCHANGE)

        def execute():
            if request.family == "capability":
                require(method in ("get", "list", "watch", "unwatch"), "unsupported_operation")
                reply = self._watches.answer(request.sender, request.content)
                if method == "get" and "output" in reply and self.binding.types:
                    output = reply["output"]
                    if files := self.binding.types.attachments(output["contract"]):
                        output["descriptors"] = files
                return reply
            require(self.membership and method in ("join", "leave"), "unsupported_operation")
            output = self.membership.change(request.sender, method)
            if method == "leave":
                self._watches.forget(request.sender)
            return {"output": output}

        return self._responses.handle(request, execute)

    async def _receive(self, p):
        messages.delivery(p, native=self.binding.encoding is Encoding.PROTOBUF)
        require(p.recipient == self.identity, "recipient_mismatch")
        if p.verb == "changed":
            await self.dispatch(p)
            return
        if p.verb == "outcome":
            call = self._calls.get((p.sender, p.content["refs"][0]))
            if call:
                await self.dispatch(self.binding.resolve(p, call.spec))
            return
        if p.verb == "action" and self.membership and p.sender not in self.membership.members:
            await self._decline(p, "not_joined")
            return
        kind = ("tool", None) if p.verb == "action" else ("event", "accepts")
        revision = self._active.get((kind[0], p.content["name"], kind[1]))
        if not revision:
            await self._decline(p, "capability_not_found")
            return
        spec = self.catalog.binding(kind[0], p.content["name"], revision, kind[1]).spec
        p = self.binding.resolve(p, spec)
        # Add a local selector only after the 0.4 wire has been validated.
        await self.dispatch(replace(p, content={**p.content, "revision": revision}))

    async def _incoming(self, conn, kind, stream, reader):
        if kind == Kind.EXCHANGE:
            async with asyncio.timeout(self.timeout):
                p = self.binding.decode(await read_frame(reader))
                response = self._answer(p)
                conn.write(stream, frame(self.binding.encode(response, request=p)), fin=True)
            return
        require(kind == Kind.DELIVERY)
        while not reader.at_eof():
            await self._receive(self.binding.decode(await read_frame(reader)))
