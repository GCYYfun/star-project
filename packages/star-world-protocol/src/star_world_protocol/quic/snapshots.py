"""Read-only, explicitly registered runtime views over an authenticated reverse exchange."""

import asyncio
from collections.abc import Callable, Mapping

from ..interaction.codec import Invalid, Packet, require, shape, strings
from . import messages
from .encoding import Binding
from .framing import Kind
from .requests import Replies
from .server import Route

type Readers = Mapping[str, Callable[[], str]]


def check_state(state: str) -> str:
    require(isinstance(state, str) and 0 < len(state) <= 256, "invalid_state")
    return state


def check_target(args: dict) -> str:
    shape(args, "target_instance")
    strings(args, "target_instance")
    return args["target_instance"]


def read_output(output: dict, instance: str) -> str:
    shape(output, "target_instance state")
    require(output["target_instance"] == instance, "instance_mismatch")
    return check_state(output["state"])


class RuntimeViews:
    """The host binds pure, short readers before opening the observation connection."""

    def __init__(self, binding: Binding, readers: Readers):
        self.binding = binding
        self.readers = dict(readers)
        self.replies = Replies(binding)

    def answer(self, packet: Packet, collector: str, identity: str) -> bytes:
        require(packet.sender == collector and packet.recipient == identity, "sender_mismatch")
        method, args = messages.request(packet, Kind.EXCHANGE, observation=True)

        def read():
            require(
                packet.family == "observe" and method == "runtime.snapshot", "unsupported_operation"
            )
            instance = check_target(args)
            require(instance in self.readers, "forbidden")
            try:
                value = self.readers[instance]()
            except Exception:
                raise Invalid("runtime_unavailable") from None
            return {"output": {"target_instance": instance, "state": check_state(value)}}

        reply = self.replies.handle(packet, read)
        return self.binding.encode(reply, request=packet)


async def read_runtime(binding: Binding, target: Route, collector: str, instance: str) -> dict:
    """Start a separate exchange, never forwarding the original viewer's credentials."""
    request = messages.query(
        collector,
        target.access.identity,
        "observe",
        "runtime.snapshot",
        {"target_instance": instance},
    )
    try:
        raw = await target.conn.exchange(binding.encode(request), 5)
        reply = binding.decode(raw, request=request)
        messages.pair(request, reply)
    except (ConnectionError, TimeoutError, asyncio.IncompleteReadError, Invalid):
        raise Invalid("runtime_unavailable") from None
    require("output" in reply.content, "snapshot_unavailable")
    output = reply.content["output"]
    read_output(output, instance)
    return output
