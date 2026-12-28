"""Launch one local island and one SDK-only visitor. This supervisor owns provisioning."""

import argparse
import asyncio
import json
import secrets
import shutil
import signal
import subprocess
import sys
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from tempfile import TemporaryDirectory

from aiohttp import ClientError, ClientSession
from star_gateway.directory import DirectoryClient, DirectoryError

from .install import ROOT, install

POLICY = {"scopes": ["scene", "walk"], "modules": ["scene", "speech", "direct"]}


@asynccontextmanager
async def process(
    *args: str | Path, cwd: Path, env: dict[str, str]
) -> AsyncIterator[asyncio.subprocess.Process]:
    """Keep each process in its own session so cleanup always stops the guest before the host."""
    child = await asyncio.create_subprocess_exec(
        *args,
        cwd=cwd,
        env=env,
        start_new_session=True,
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
    )
    try:
        yield child
    finally:
        if child.returncode is None:
            try:
                child.send_signal(signal.SIGINT)
            except ProcessLookupError:
                pass
            try:
                await asyncio.wait_for(child.wait(), 8)
            except TimeoutError:
                child.kill()
                await child.wait()


async def admission(client: DirectoryClient, admin: str, args: argparse.Namespace) -> dict:
    """Remember a public subject, never a ticket, administrator or controller credential."""
    path = args.data / "demo-character.json"
    if path.exists():
        saved = json.loads(path.read_text())
        record = await client.describe(admin, saved["subject_id"])
        if record["owner_id"] != saved["owner_id"] or record["state"] not in {
            "offline",
            "registered",
        }:
            raise ValueError("当前存档不属于可启动的演示角色")
        if args.name and record["name"] != args.name:
            raise ValueError("已有存档，请用原角色名或另选 --data 目录")
    else:
        if args.link_only:
            raise ValueError("请先在相同 --data 目录运行一次游戏并添加联系人")
        record = await client.register(
            admin, owner_id="local-" + secrets.token_hex(12), name=args.name or "听澜", **POLICY
        )
        saved = {key: record[key] for key in ("subject_id", "owner_id")}
        with path.open("x", encoding="utf-8") as output:
            json.dump(saved, output)
    policy = {**POLICY, "modules": ["direct"]} if args.link_only else POLICY
    grant = await client.grant(
        admin,
        record["subject_id"],
        generation=record["generation"],
        owner_id=record["owner_id"],
        **policy,
    )
    return await client.ticket(grant["controller_token"], args.binding)


async def run(args: argparse.Namespace, folder: Path, python: Path) -> None:
    # No ambient model settings or credentials are needed, even in the mixed demo.
    admin = secrets.token_urlsafe(32)
    shared = {"HOME": str(Path.home()), "LANG": "en_US.UTF-8"}
    mode = ["--link-only"] if args.link_only else ["--no-residents"] if args.no_residents else []
    async with process(
        sys.executable,
        "-I",
        "-u",
        "-m",
        "star_launcher",
        "up",
        "harbor",
        "--port",
        str(args.port),
        "--ac-port",
        "0",
        "--data",
        args.data,
        *mode,
        cwd=ROOT,
        env={**shared, "STAR_DIRECTORY_ADMIN_TOKEN": admin},
    ) as host:
        async with asyncio.timeout(25):
            async for line in host.stdout:
                if line.startswith(b"AC Directory "):
                    port = int(line.split(b":")[-1].split(b"/")[0])
                    break
            else:
                raise ValueError("星港未能启动，请查看端口及存档目录")
        async with ClientSession() as http:
            ticket = await admission(DirectoryClient(http, port), admin, args)

        flags = []
        if args.binding != "ws":
            shutil.copyfile(args.data / "ac/tls/localhost.crt", folder / "public.crt")
            flags.extend(["--ca", "public.crt"])
        if args.link_only:
            flags.append("--direct-only")
        async with process(
            python, "-I", "agent.py", *flags, cwd=folder, env={**shared, "HOME": str(folder)}
        ) as ac:
            ac.stdin.write(json.dumps(ticket).encode() + b"\n")
            await ac.stdin.drain()
            ac.stdin.close()
            line = await asyncio.wait_for(ac.stdout.readline(), 20)
            if not line or json.loads(line).get("state") != "ready":
                raise ValueError("第三方 AC 未就绪")
            url = f"http://127.0.0.1:{args.port}/"
            if not args.link_only:
                print(f"Star Game  {url}game/", flush=True)
            print(f"Star Link  {url}", flush=True)
            print(f"独立 AC 已接入 · {args.binding} · 按 Ctrl+C 一起停止", flush=True)
            jobs = [asyncio.create_task(p.wait()) for p in (host, ac)]
            try:
                await asyncio.wait(jobs, return_when=asyncio.FIRST_COMPLETED)
                raise ValueError("星港或第三方进程已离线，请重新启动示例")
            finally:
                for job in jobs:
                    job.cancel()
                await asyncio.gather(*jobs, return_exceptions=True)


def main() -> None:
    parser = argparse.ArgumentParser(description="本机星港 + 只依赖 SWP 的第三方 AC")
    parser.add_argument("--port", type=int, default=8720)
    parser.add_argument("--data", type=Path, default=Path(".star-space/ac-demo"))
    parser.add_argument("--name", help="新存档的 AC 名称，默认为听澜")
    parser.add_argument("--binding", choices=["ws", "json1", "pb1"], default="ws")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--no-residents", action="store_true", help="关闭内置居民和个人助手")
    mode.add_argument("--link-only", action="store_true", help="只恢复已建立的联系，不启动 World")
    args = parser.parse_args()
    args.data = args.data.resolve()
    if args.name is not None and not (
        args.name == args.name.strip() and args.name.isprintable() and 1 <= len(args.name) <= 12
    ):
        parser.error("请输入 1 到 12 个可显示字符")
    if args.link_only and not (args.data / "demo-character.json").is_file():
        parser.error("--link-only 需要已启动过的演示存档")
    # The child processes use separate sessions. A service manager stopping
    # this launcher must unwind the same cleanup path as Ctrl+C.
    previous = signal.signal(signal.SIGTERM, signal.default_int_handler)
    try:
        apps = ("link",) if args.link_only else ("game", "link")
        if not all((ROOT / f"apps/star-{app}/web/build/index.html").is_file() for app in apps):
            subprocess.run(["pnpm", "build"], cwd=ROOT, check=True)
        with TemporaryDirectory(prefix="star-ac-") as scratch:
            folder = Path(scratch).resolve()
            python = install(folder)
            asyncio.run(run(args, folder, python))
    except KeyboardInterrupt:
        return
    except DirectoryError as exc:
        parser.error(f"Directory 拒绝了演示角色的申请（{exc.code}）")
    except subprocess.SubprocessError:
        parser.error(
            "无法准备独立环境，请先在项目根目录执行 uv sync --locked 和 pnpm install --frozen-lockfile"
        )
    except (ClientError, OSError, TimeoutError, ValueError, KeyError) as exc:
        parser.error(str(exc) or type(exc).__name__)
    finally:
        signal.signal(signal.SIGTERM, previous)


if __name__ == "__main__":
    main()
