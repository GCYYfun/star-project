"""Use the actual CLI, an independent service and an unmodified reference client."""

import asyncio
import json
import os
import secrets
import sys
from contextlib import asynccontextmanager
from pathlib import Path

import pytest
from aiohttp import ClientSession
from star_world_protocol import SWPClient, Tool, quic

ROOT = Path(__file__).resolve().parents[1]
SDK = Path(os.getenv("SWP_REFERENCE_PYTHON", "")).absolute()
ENV = {k: os.environ[k] for k in ("HOME", "PATH", "TMPDIR", "SYSTEMROOT") if k in os.environ}
TOOL = {
    "name": "inspect",
    "revision": "1",
    "description": "Inspect the station",
    "input_schema": {"type": "object"},
    "output_schema": {
        "type": "object",
        "properties": {"text": {"type": "string"}},
        "required": ["text"],
        "additionalProperties": False,
    },
}


@asynccontextmanager
async def command(path, encoding, env):
    # Use the published example with ephemeral ports so this can run beside a real server.
    template = (ROOT / "apps/star-gateway/managed.toml").read_text()
    for port in ("8720", "8721", "8722", "8723"):
        template = template.replace(f"= {port}", "= 0")
    path.write_text(template.replace('"pb1"', json.dumps(encoding)))
    proc = await asyncio.create_subprocess_exec(
        sys.executable,
        "-I",
        "-B",
        "-m",
        "star_gateway",
        str(path),
        cwd=path.parent,
        env=env,
        stdout=asyncio.subprocess.PIPE,
    )
    try:
        host, *ports = (await proc.stdout.readline()).decode().split()
        assert host == "127.0.0.1"
        yield {k: int(v) for k, v in (part.split("=") for part in ports)}
    finally:
        if proc.returncode is None:
            proc.terminate()
        try:
            await asyncio.wait_for(proc.wait(), 6)
        except TimeoutError:
            proc.kill()
            await proc.wait()
            raise
        assert proc.returncode == 0


@pytest.mark.skipif(not SDK.is_file(), reason="SWP_REFERENCE_PYTHON required")
@pytest.mark.parametrize("mode", ["ws", "json1", "pb1"])
async def test_original_client_can_use_delegated_ticket(tmp_path, mode):
    env = ENV.copy()
    for name in ("GATEWAY", "GATEWAY_ADMIN", "STATION_WS", "STATION_QUIC"):
        env[f"STAR_{name}_TOKEN"] = secrets.token_urlsafe(32)
    binding = "ws" if mode == "ws" else "quic"
    encoding = "pb1" if mode == "pb1" else "json1"
    observed = []

    def inspect(ctx, _):
        observed.append(ctx.sender)
        return {"text": "visible"}

    async with (
        asyncio.timeout(24),
        command(tmp_path / "gateway.toml", encoding, env) as ports,
        ClientSession() as http,
    ):
        base = f"http://127.0.0.1:{ports['control']}/gateway/v1"
        admin = {"Authorization": "Bearer " + env["STAR_GATEWAY_ADMIN_TOKEN"]}
        model = {"Authorization": "Bearer " + env["STAR_GATEWAY_TOKEN"]}
        async with http.post(
            f"http://127.0.0.1:{ports['http']}/v1/responses",
            headers=model,
            json={"input": "hello", "model": "local"},
        ) as response:
            assert (await response.json())["output"][0]["content"][0]["text"] == "hello"

        ca = tmp_path / ".star-space/tls/localhost.crt"
        tools = [Tool(TOOL, inspect)]
        station = (
            SWPClient(
                f"ws://127.0.0.1:{ports['ws']}/swp",
                identity="station",
                token=env["STAR_STATION_WS_TOKEN"],
                tools=tools,
            )
            if binding == "ws"
            else quic.Client(
                quic.Target("127.0.0.1", ports["quic"], ca),
                identity="station",
                role="world",
                membership=quic.Membership("Welcome"),
                token=env["STAR_STATION_QUIC_TOKEN"],
                tools=tools,
                encoding=mode,
            )
        )
        async with station:
            async with http.post(
                f"{base}/{binding}/sessions",
                headers=admin,
                json={"targets": ["station"], "ttl": 30},
            ) as response:
                assert response.status == 201
                ticket = await response.json()
            client = await asyncio.create_subprocess_exec(
                str(SDK),
                "-I",
                "-B",
                str(ROOT / "tests/interop/reference_admission.py"),
                str(ca),
                cwd=tmp_path,
                env=ENV,
                stdin=asyncio.subprocess.PIPE,
            )
            try:
                await client.communicate(json.dumps(ticket).encode())
                assert client.returncode == 0
            finally:
                if client.returncode is None:
                    client.kill()
                    await client.wait()
            assert observed == [ticket["peer_id"]]
