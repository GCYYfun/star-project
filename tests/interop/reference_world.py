"""An unmodified SWP 0.4 WorldRuntime provides a tool to the Star Space SDK."""

import asyncio
import sys

from quic_transport import TLS, Options
from swp import Protocol
from swp.bindings.quic_json1 import make_profile
from swp.common.auth import Grant, TrustedPeer
from swp.interaction.runtime import ToolBinding
from swp.runtimes import WorldRuntime
from swp.sdk.interaction import InteractionClient


async def main():
    async def sense(context, _):
        await context.progress("accepted", {"text": "reading"})
        return {"text": "high tide"}

    spec = {
        "name": "tide",
        "revision": "2",
        "description": "Read the tide",
        "input_schema": {"type": "object", "additionalProperties": False},
    }
    runtime = WorldRuntime("island", tools=[ToolBinding(spec, sense)])
    allow = Grant(
        "interaction.receive",
        frozenset(
            [
                "system.join",
                "system.leave",
                "capability.list",
                "capability.get",
                "message.action:tide",
            ]
        ),
        frozenset(["island"]),
    )
    explorer = TrustedPeer("navigator", Protocol.INTERACTION, "island", (allow,))
    try:
        settings = Options(
            profile=make_profile(Protocol.INTERACTION),
            tls=TLS(ca_file=sys.argv[2], server_name="localhost"),
        )
        async with InteractionClient.connect(
            "127.0.0.1",
            int(sys.argv[1]),
            identity="island",
            token="isle",
            options=settings,
            runtime=runtime,
            router_identity="router",
            peers={"navigator": explorer},
        ):
            print("ready", flush=True)
            await asyncio.to_thread(sys.stdin.readline)
    finally:
        await runtime.aclose()


asyncio.run(main())
