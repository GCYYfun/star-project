"""End-to-end identity check using temporary storage, real CLI nodes and external processes."""

import asyncio
import json
import os
import secrets
import shutil
import sys
from contextlib import asynccontextmanager
from pathlib import Path
from tempfile import TemporaryDirectory

from aiohttp import ClientSession
from star_game import Player
from star_gateway.directory import DirectoryClient
from star_gateway.directory.contracts import ATTACH, Attach
from star_world_protocol import quic

ROOT = Path(__file__).resolve().parents[1]
ENV = {k: os.environ[k] for k in ("PATH", "HOME", "TMPDIR", "SYSTEMROOT") if k in os.environ}
SCOPES = ["scene", "walk", "use"]


async def stop(process):
    if process.returncode is None:
        process.terminate()
    try:
        await asyncio.wait_for(process.wait(), 8)
    except TimeoutError:
        process.kill()
        await process.wait()
        raise


@asynccontextmanager
async def node(folder: Path, admin: str):
    process = await asyncio.create_subprocess_exec(
        sys.executable,
        "-B",
        "-m",
        "star_game.node",
        "--database",
        str(folder / "characters.db"),
        "--control",
        "0",
        "--ws",
        "0",
        "--json1",
        "0",
        "--pb1",
        "0",
        cwd=ROOT,
        env={**ENV, "STAR_DIRECTORY_ADMIN_TOKEN": admin},
        stdout=asyncio.subprocess.PIPE,
    )
    try:
        ready = await asyncio.wait_for(process.stdout.readline(), 15)
        host, *fields = ready.decode().split()
        assert host == "127.0.0.1"
        ports = dict(field.split("=") for field in fields)
        async with ClientSession() as http:
            yield DirectoryClient(http, int(ports["control"]))
    finally:
        await stop(process)
    assert process.returncode == 0


async def external(folder, ticket, *, crash=False, reference=None):
    """Only a ticket on stdin and a copy of the public certificate go to the AC."""
    with TemporaryDirectory() as empty:
        ca = shutil.copyfile(folder / "tls/localhost.crt", Path(empty) / "public.crt")
        if reference:
            args = [reference, "-I", "-B", ROOT / "tests/interop/reference_ac.py", ca]
        else:
            args = [
                os.environ.get("STAR_SWP_PYTHON", sys.executable),
                "-I",
                "-B",
                ROOT / "examples/directory_agent.py",
                "--ca",
                ca,
            ]
            if crash:
                args += ["--gather", "--stay"]
        process = await asyncio.create_subprocess_exec(
            *args,
            env=ENV,
            cwd=empty,
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
        )
        try:
            async with asyncio.timeout(18):
                process.stdin.write(json.dumps(ticket).encode() + b"\n")
                await process.stdin.drain()
                process.stdin.close()
                line = await process.stdout.readline()
                if not line:
                    raise RuntimeError("External agent exited without a receipt")
                result = json.loads(line)
                if crash:
                    # End only the disposable test process, with no ac.detach or system.leave.
                    process.kill()
                code = await process.wait()
                assert (code < 0) if crash else (code == 0)
                return result
        finally:
            if process.returncode is None:
                await stop(process)


async def observer(folder, ticket):
    """Another implementation. A read-only AC using typed operations instead of raw calls."""
    address = ticket["endpoint"]
    async with quic.Client(
        quic.Target(address["host"], address["port"], folder / "tls/localhost.crt"),
        identity=ticket["peer_id"],
        token=ticket["token"],
        encoding="pb1",
    ) as peer:
        ac = await ATTACH.invoke(
            peer,
            ticket["services"]["directory"],
            Attach(profile="1", modules=["scene"], required=["scene"]),
            intent="observe",
        )
        assert ac.scopes == ["scene"]
        world = ticket["services"]["world"]
        await peer.join(world)
        player = Player(peer, world)
        await player.join(ac.name)
        view = await player.sense()
        body = next(a for a in view.scene.actors if a.id == view.self_id)
        return {
            "subject_id": ac.subject_id,
            "epoch": ac.epoch,
            "actor_id": view.self_id,
            "name": body.name,
            "role": body.role,
            "destination": body.route.points[-1].model_dump(),
            "pack": view.pack.model_dump(),
        }


async def verify(folder: Path, reference: Path | None = None):
    admin = secrets.token_urlsafe(32)
    owner = "operator-" + secrets.token_hex(6)
    name = "岚" + secrets.token_hex(3)
    records, peers = [], []
    async with node(folder, admin) as client:
        character = await client.register(admin, owner_id=owner, name=name, scopes=SCOPES)
        subject = character["subject_id"]
        grant = await client.grant(admin, subject, generation=0, owner_id=owner, scopes=SCOPES)
        controller = grant["controller_token"]
        ticket = await client.ticket(controller, "ws")
        records.append(await external(folder, ticket, crash=True))
        peers.append(ticket["peer_id"])
        async with asyncio.timeout(5):
            for delay in (0, 0.05, 0.1, 0.25, 0.5, 1, 2):
                await asyncio.sleep(delay)
                if (await client.describe(admin, subject))["state"] == "offline":
                    break
            else:
                raise TimeoutError("Gateway has not observed the disconnect")
        again = await client.ticket(controller, "json1")
        records.append(await external(folder, again))
        peers.append(again["peer_id"])

    async with node(folder, admin) as client:
        restored = await client.describe(admin, subject)
        assert restored["state"] == "offline" and restored["epoch"] == 2
        # Keep the operator. Rotate its grant before the replacement program starts.
        third = await client.ticket(controller, "pb1")
        records.append(await external(folder, third))
        peers.append(third["peer_id"])
        replacement = await client.grant(
            admin, subject, generation=restored["generation"], owner_id=owner, scopes=["scene"]
        )
        last = await client.ticket(replacement["controller_token"], "pb1")
        if reference:
            records.append(await external(folder, last, reference=reference))
        else:
            records.append(await observer(folder, last))
        peers.append(last["peer_id"])

    assert len(set(peers)) == len({r["actor_id"] for r in records}) == 4
    assert [r["epoch"] for r in records] == [1, 2, 3, 4]
    assert records[0]["pack"]["items"]["wood"] == 2
    for item in records:
        assert (item["subject_id"], item["name"], item["role"]) == (subject, name, "agent")
        assert item["pack"] == records[0]["pack"]
        assert item["destination"] == records[0]["destination"]
    return records


if __name__ == "__main__":
    with TemporaryDirectory() as tmp:
        sdk = os.getenv("SWP_REFERENCE_PYTHON")
        records = asyncio.run(verify(Path(tmp), Path(sdk) if sdk else None))
        print("主体", records[0]["subject_id"])
        print("控制代次", [r["epoch"] for r in records])
        print("四次入场，身体各不相同，位置与背包一致。木材", records[-1]["pack"]["items"]["wood"])
        print("最后一次使用原版 SDK" if sdk else "最后一次使用只读观察程序，未测试原版 SDK")
