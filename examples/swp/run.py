"""Trusted launcher. It never calls a peer's handler or reads the world's memory."""

import asyncio
import json
import os
import secrets
import sys
import tomllib
from contextlib import AsyncExitStack, asynccontextmanager
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import uuid4

from aiohttp import ClientSession
from star_gateway import Admission, GatewayClient, GatewayError
from star_world_protocol import Endpoint

HERE = Path(__file__).resolve().parent
MODES = ("ws", "json1", "pb1", "mixed")
GUIDE, ISLAND = "guide", "island"


@asynccontextmanager
async def process(module: str, *args: str, env=None, config=None):
    """Stdin is private configuration and lifetime control. Stdout carries one result."""
    base = {k: os.environ[k] for k in ("PATH", "HOME", "TMPDIR", "SYSTEMROOT") if k in os.environ}
    child = await asyncio.create_subprocess_exec(
        sys.executable,
        "-B",
        "-m",
        module,
        *args,
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        cwd=HERE.parents[1],
        env={**base, **(env or {})},
    )
    try:
        if config is not None:
            child.stdin.write(json.dumps(config).encode() + b"\n")
            await child.stdin.drain()
        async with asyncio.timeout(15):
            line = await child.stdout.readline()
        if not line:
            raise RuntimeError(f"{module} exited before sending a result")
        yield json.loads(line)
    finally:
        child.stdin.close()
        if config is None and child.returncode is None:
            try:
                child.terminate()
            except ProcessLookupError:
                pass
        try:
            async with asyncio.timeout(8):
                await child.wait()
        except TimeoutError:
            child.kill()
            await child.wait()
            raise
    if child.returncode != 0:
        raise RuntimeError(f"{module} failed on shutdown")


def worker(role: str, connections: list[dict], **settings):
    return process("examples.swp.worker", role, config={"connections": connections, **settings})


def connection(endpoint: Endpoint, identity: str, token: str, ca: Path) -> dict:
    return {
        "identity": identity,
        "token": token,
        "endpoint": endpoint.model_dump(),
        "ca": str(ca) if endpoint.binding == "quic" else None,
    }


async def disconnected(control: GatewayClient, grant: Admission):
    async with asyncio.timeout(5):
        for delay in (0, 0.02, 0.05, 0.1, 0.25, 0.5, 1, 2):
            await asyncio.sleep(delay)
            if (await control.get(grant.binding, grant.peer_id)).state == "disconnected":
                return
        raise TimeoutError("Gateway did not observe the Human disconnect")


async def run(mode: str, level: int = 7) -> dict:
    if mode not in MODES or type(level) is not int or not 1 <= level <= 10:
        raise ValueError("Expected ws, json1, pb1 or mixed and a level in 1..10")
    bindings = ["ws", "quic"] if mode == "mixed" else ["ws" if mode == "ws" else "quic"]
    encoding = "json1" if mode == "json1" else "pb1"
    template = (HERE / "gateway.toml").read_text()
    sources = {
        (item["identity"], item["binding"]): item["token_env"]
        for item in tomllib.loads(template)["peer"]
    }
    credentials = {name: secrets.token_urlsafe(32) for name in sources.values()}
    admin, api = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
    credentials.update(STAR_GATEWAY_ADMIN_TOKEN=admin, STAR_GATEWAY_TOKEN=api)
    with TemporaryDirectory(prefix="star-peers-") as temp:
        path = Path(temp) / "gateway.toml"
        path.write_text(f'interaction_encoding = "{encoding}"\n' + template)
        ca = path.parent / ".star-space/tls/localhost.crt"
        async with (
            process("star_gateway", str(path), "--ready-json", env=credentials) as bound,
            ClientSession() as http,
            AsyncExitStack() as services,
        ):
            ports = bound["ports"]
            control = GatewayClient(http, ports["control"], token=admin)
            status = await control.status()

            def routes(name):
                return [
                    connection(
                        status.bindings[binding].endpoint,
                        name,
                        credentials[sources[name, binding]],
                        ca,
                    )
                    for binding in bindings
                ]

            await services.enter_async_context(
                worker(
                    "world", routes(ISLAND), agent=GUIDE, writable="ws" if mode == "ws" else "quic"
                )
            )
            await services.enter_async_context(
                worker(
                    "agent",
                    routes(GUIDE),
                    world=ISLAND,
                    model={
                        "base_url": f"http://127.0.0.1:{ports['http']}",
                        "token": api,
                        "model": "demo",
                    },
                )
            )
            status = await control.status()
            targets = [GUIDE, ISLAND]
            for binding in bindings:
                if not all(status.bindings[binding].services[name] for name in targets):
                    raise RuntimeError("Gateway cannot see the expected peers")

            grant = await control.issue(bindings[0], targets, ttl=90)
            task = dict(agent=GUIDE, world=ISLAND, task_id=uuid4().hex, level=level)

            async def human(ticket, *, replay):
                route = connection(ticket.endpoint, ticket.peer_id, ticket.token, ca)
                async with worker("human", [route], task=dict(task, replay=replay)) as result:
                    return result

            try:
                first = await human(grant, replay=False)
                await disconnected(control, grant)
                again = await control.reissue(grant.binding, grant.peer_id)
                if grant.token == again.token or grant.peer_id != again.peer_id:
                    raise RuntimeError("Invalid ticket rotation")
                second = await human(again, replay=True)
                if (
                    first["before"] != {"level": 0, "revision": 0}
                    or first["report"]["state"] != second["before"]
                    or first["outcome"] != second["outcome"]
                    or first["report"] != second["report"]
                ):
                    raise RuntimeError("Original receipt was not recovered")
            finally:
                await control.revoke(grant.binding, grant.peer_id)
            try:
                await control.reissue(grant.binding, grant.peer_id)
            except GatewayError as exc:
                if exc.code != "session_not_found":
                    raise
            else:
                raise RuntimeError("Revoked session received a new ticket")

            return {
                "mode": mode,
                "protocols": [status.bindings[b].protocol for b in bindings],
                "peer_id": grant.peer_id,
                "replayed_outcome": second["outcome"],
                "revoked": True,
                **first,
            }
