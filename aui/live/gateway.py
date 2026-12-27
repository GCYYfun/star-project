"""Run one authenticated SWP exchange. The parent owns this loopback hub's lifetime."""

import asyncio
import json
import secrets
import sys

from star_gateway import listen, router_app
from star_world_protocol import Credential, Router, websocket


def emit(value: dict) -> None:
    print(json.dumps(value, ensure_ascii=False, allow_nan=False), flush=True)


async def exchange() -> None:
    # Only the parent can start the private one-shot loopback link.
    if sys.stdin.buffer.readline(2) != b"\n":
        return
    chat, agent = secrets.token_urlsafe(24), secrets.token_urlsafe(24)
    router = Router(
        [
            Credential("chat", chat, frozenset({"agent"})),
            Credential("agent", agent, frozenset({"chat"})),
        ]
    )
    async with listen(router_app(router), 0) as port:
        url = f"ws://127.0.0.1:{port}/swp"
        async with websocket.Client(url, identity="chat", token=chat, timeout=100) as reader:
            # Only the host receives the short-lived provider credential.
            emit({"url": url, "ticket": agent})
            raw = await asyncio.to_thread(sys.stdin.buffer.readline, 163840)
            if raw in (b"3\n", b"4\n"):
                revision = raw.decode().strip()
                # Discover the public display contract only after agent admission.
                # No action or model request is allowed until the actual command.
                await reader.discover("agent", "tool", "assistant.answer", revision)
                emit({"ready": revision})
                raw = await asyncio.to_thread(sys.stdin.buffer.readline, 163840)
            if not raw:
                return
            request = json.loads(raw)
            call = await reader.start_action(
                "agent",
                "assistant.answer",
                request["revision"],
                "display",
                request["params"],
                action_id=request["id"],
            )
            async for outcome in call:
                emit(outcome)


if __name__ == "__main__":
    try:
        asyncio.run(exchange())
    except Exception:
        # Missing terminal means outcome unknown. Never copy request bodies or diagnostics to HTTP.
        sys.exit(1)
