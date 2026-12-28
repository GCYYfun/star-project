"""Observe four real SWP processes in one loopback-only browser window."""

import argparse
import asyncio
import json
import os
import re
import signal
import sys
from contextlib import suppress
from pathlib import Path
from tempfile import TemporaryDirectory

from aiohttp import WSMsgType, web

HERE = Path(__file__).resolve().parent
SOCKETS = web.AppKey("sockets", set)
SCRIPTS = {
    "hub": ("hub_demo.py", "等待 World"),
    "world": ("world_client_demo.py", "World 就绪"),
    "agent": ("agent_client_demo.py", "Agent 就绪"),
    "human": ("human_client_demo.py", "world inspect |"),
}
# Only the instructions are scripted. Results come from the subprocesses.
STEPS = [
    ("hub", "", "启动 Hub", "Hub 在本机监听 QUIC JSON，等待三个客户端连接。"),
    ("world", "", "World 接入", "World 建立连接，管理雾岛上的成员、距离和信标。"),
    ("agent", "", "Agent 加入世界", "Agent 查询点灯工具，World 反查事件接收能力和答复工具。"),
    (
        "human",
        "",
        "Human 加入世界",
        "双方都通过 capability.watch 取得基线。Human 在 6 格外关注信标，靠近后才生效。",
    ),
    (
        "human",
        "agent 你好",
        "远处尝试交谈",
        "按名称查询 world.say。World 没有公开它，客户端还不能发起交谈动作。",
    ),
    ("world", "light 3", "远处的灯光", "World 调整亮度。对比 Agent 和 Human 谁收到了这次事件。"),
    (
        "human",
        "world move 4",
        "走到 4 格处",
        "World 只推送新增的 beacon.locate。Human 无需查询目录。",
    ),
    (
        "human",
        "world move 2",
        "进入 2 格范围",
        "一条 capability.changed 带来交谈工具和信标事件，入场时的关注开始生效。",
    ),
    ("human", "agent 你好", "再次打招呼", "再次尝试交谈。World 核对当前距离后，把请求转交 Agent。"),
    (
        "human",
        "agent 请帮我点亮信标",
        "委托 Agent 点灯",
        "对比两端的 beacon.changed 事件，再看 Agent 经 World 返回的答复。",
    ),
    ("human", "world inspect", "读回亮度", "将 World 的当前亮度和版本与上一步的两条事件对照。"),
    (
        "human",
        "world move 3",
        "离开交谈范围",
        "退到 3 格。World 收回交谈工具和信标事件，保留定位工具。",
    ),
    (
        "human",
        "agent 你好",
        "再次尝试交谈",
        "Human 用缓存的 world.say 契约再次发起动作。World 按当前距离拒绝转交。",
    ),
    (
        "world",
        "light 7",
        "再看一次事件范围",
        "只有 Agent 收到调光事件。接下来观察位置变化如何影响交谈。",
    ),
    (
        "human",
        "world move 4",
        "移动但目录不变",
        "Human 从 3 格走到 4 格。工具和事件没变，只有移动动作与结果。",
    ),
    (
        "agent",
        "world move 2",
        "Agent 走近 Human",
        "Human 停在 x=4。Agent 走近，World 单独向 Human 推送 world.say，灯塔仍在感知范围外。",
    ),
    (
        "human",
        "agent 你好",
        "原地向 Agent 问好",
        "Human 没有移动。新工具立即可用，交谈仍由 World 转交。",
    ),
    (
        "agent",
        "reply off",
        "Agent 暂停回复",
        "位置不变。Agent 通知 World 收回 guide.reply，World 随即向 Human 收回 world.say。",
    ),
    (
        "human",
        "agent 你好",
        "暂停时尝试交谈",
        "Human 使用缓存的旧契约。World 拒绝请求，未向 Agent 发起调用。",
    ),
    (
        "agent",
        "reply on",
        "Agent 恢复回复",
        "Agent 重新提供 guide.reply。World 确认双方仍相距 2 格，向 Human 重新开放 world.say。",
    ),
    ("human", "agent 你好", "恢复后再次问好", "仍在原地，Human 已能再次通过 World 与 Agent 交谈。"),
    (
        "agent",
        "world move 0",
        "Agent 走远",
        "Human 仍在 x=4。World 只收回 world.say。切回四终端，可继续移动 Agent 或 Human。",
    ),
]
INPUTS = {
    "agent": re.compile(r"world move [0-6]|(?:reply|beacon) (?:off|on)"),
    "world": re.compile(r"light (?:[1-9]|10)"),
    "human": re.compile(
        r"world (?:inspect|locate|move [0-6])|agent (?:你好|hello|请帮我点亮信标|点亮信标|light (?:[1-9]|10))"
    ),
}


class Demo:
    """One tab owns one private set of processes and a single ordered input stream."""

    def __init__(self, folder: str) -> None:
        self.folder = folder
        self.processes: dict[str, asyncio.subprocess.Process] = {}
        self.tasks: list[asyncio.Task] = []
        self.output: asyncio.Queue[tuple[str, str | None]] = asyncio.Queue()
        self.count = 0
        self.manual = False

    async def read(self, role: str, pipe: asyncio.StreamReader) -> None:
        try:
            while raw := await pipe.readline():
                if text := raw.decode().strip():
                    self.output.put_nowait((role, text))
        finally:
            self.output.put_nowait((role, None))

    async def start(self, role: str) -> None:
        env = {
            k: os.environ[k] for k in ("PATH", "HOME", "TMPDIR", "SYSTEMROOT") if k in os.environ
        }
        proc = await asyncio.create_subprocess_exec(
            sys.executable,
            "-B",
            "-u",
            SCRIPTS[role][0],
            cwd=HERE,
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            env={
                **env,
                "SWP_DEMO_PORT": "0",
                "SWP_DEMO_DIR": self.folder,
                "PYTHONUTF8": "1",
                "SWP_DEMO_PACKETS": "1",
            },
        )
        self.processes[role] = proc
        self.tasks.append(asyncio.create_task(self.read(role, proc.stdout)))

    async def close(self) -> None:
        # Let members leave while World and Hub are still available.
        for role, proc in reversed(self.processes.items()):
            if proc.returncode is None:
                with suppress(ProcessLookupError, BrokenPipeError, ConnectionResetError):
                    if role in INPUTS:
                        proc.stdin.write(b"quit\n")
                        proc.stdin.close()
                    else:
                        proc.send_signal(signal.SIGINT if os.name == "posix" else signal.SIGTERM)
                try:
                    await asyncio.wait_for(proc.wait(), timeout=2)
                except TimeoutError:
                    with suppress(ProcessLookupError):
                        proc.kill()
                    await proc.wait()
        await asyncio.gather(*self.tasks, return_exceptions=True)

    def select(self, data: dict) -> tuple[str, str, str, str]:
        if data == {"action": "next"} and not self.manual and self.count < len(STEPS):
            return STEPS[self.count]
        if not isinstance(data, dict) or set(data) != {"role", "command"}:
            raise ValueError
        role, command = data["role"], data["command"]
        if (
            self.count < 4
            or not isinstance(role, str)
            or role not in INPUTS
            or not isinstance(command, str)
            or not INPUTS[role].fullmatch(command)
        ):
            raise ValueError
        self.manual = True
        return (
            role,
            command,
            f"{role.title()} · {command}",
            "自由交互中。可继续输入命令，或重新运行完整演示。",
        )

    async def step(self, ws: web.WebSocketResponse, step: tuple[str, str, str, str]) -> None:
        role, command, title, note = step
        await ws.send_json(
            {
                "frame": {
                    "role": role,
                    "input": command or "python " + SCRIPTS[role][0],
                    "title": title,
                    "note": note,
                    "manual": self.manual,
                }
            }
        )
        if not command:
            await self.start(role)
        else:
            pipe = self.processes[role].stdin
            pipe.write((command + "\n").encode())
            await pipe.drain()

        # Outcomes and event deliveries can arrive in either order. Wait for every
        # recipient announced by World before letting the next command start.
        ready = False
        listeners: set[str] = set()
        heard: set[str] = set()
        packets = []
        paths = []
        checks = {}
        moving = command.startswith("world move ")
        switching = command.startswith(("reply ", "beacon "))
        wait_for_world = moving or switching or command.startswith("agent ")
        changed = False
        while True:
            if ready and not wait_for_world and listeners <= heard:
                # Let already-written lines in the other pipes reach the reader tasks.
                try:
                    source, line = await asyncio.wait_for(self.output.get(), 0.04)
                except TimeoutError:
                    break
            else:
                source, line = await self.output.get()
            if line is None:
                raise ConnectionError(f"{source} exited")
            if source != "hub" and line.startswith("@checked "):
                checks[source] = json.loads(line.removeprefix("@checked "))
                continue
            if source == "hub" and line.startswith("@swp "):
                sender, recipient, packet = json.loads(line.removeprefix("@swp "))
                # Hub reads and writes one forwarded envelope without yielding.
                # Only fold an actual matching write into its preceding read.
                if (
                    sender == "router"
                    and packets
                    and paths[-1][-1] == sender
                    and packets[-1] == packet
                ):
                    paths[-1].append(recipient)
                else:
                    packets.append(packet)
                    paths.append([sender, recipient])
                continue
            await ws.send_json({"line": [source, line]})
            if source == "world" and "目录更新 → " in line:
                wait_for_world = False
                listeners = set(line.split(" → ")[-1].split(", ")) & {"agent", "human"}
            if source == "world" and line.startswith("[World] beacon.changed"):
                wait_for_world = False
                changed = True
                listeners = set(line.split(" → ")[-1].split(", ")) & {"agent", "human"}
            if line.startswith(("[事件]", "[增量]")):
                heard.add(source)
            if source == role:
                if not command:
                    ready = SCRIPTS[role][1] in line
                elif switching and line.startswith("[向导]"):
                    ready = True
                    if "无变化" in line:
                        wait_for_world = False
                elif role == "world":
                    ready = changed
                elif line.startswith(
                    (
                        "[World]",
                        "[Agent 经 World]",
                        "[查询失败]",
                        "[rejected]",
                        "[failed]",
                        "[未知]",
                        "[未送达]",
                    )
                ):
                    ready = True
                    if not line.startswith("[World]") and "信标已点亮" not in line:
                        wait_for_world = False
        self.count += 1
        await ws.send_json({"done": True, "packets": packets, "paths": paths, "checks": checks})


async def session(request: web.Request) -> web.WebSocketResponse:
    if request.headers.get("Origin") != f"http://{request.host}":
        raise web.HTTPForbidden()
    ws = web.WebSocketResponse(heartbeat=20, max_msg_size=1024)
    await ws.prepare(request)
    request.app[SOCKETS].add(ws)
    with TemporaryDirectory(prefix="swp-terms-") as folder:
        demo = Demo(folder)
        try:
            async for msg in ws:
                if msg.type != WSMsgType.TEXT:
                    break
                try:
                    step = demo.select(msg.json())
                except ValueError:
                    await ws.send_json({"invalid": "请从终端的命令列表中选择有效命令。"})
                    continue
                async with asyncio.timeout(15):
                    await demo.step(ws, step)
        except (TimeoutError, OSError):
            if not ws.closed:
                with suppress(ConnectionError):
                    await ws.send_json({"error": "进程中断或超时，请重新运行。"})
        finally:
            request.app[SOCKETS].discard(ws)
            # The HTTP handler can be cancelled just after the close handshake.
            # Keep the credential directory alive until all four children exit.
            shutdown = asyncio.create_task(demo.close())
            try:
                await asyncio.shield(shutdown)
            except asyncio.CancelledError:
                await shutdown
                raise
    return ws


def page() -> str:
    html = (HERE / "terminals.html").read_text()
    data = {"steps": STEPS, "record": None}
    return (
        html.replace("__DATA__", json.dumps(data, ensure_ascii=False))
        .replace("/*__CSS__*/", (HERE / "terminals.css").read_text())
        .replace("/*__PACKET_CSS__*/", (HERE / "packets.css").read_text())
        .replace("/*__SEQUENCE_CSS__*/", (HERE / "sequence.css").read_text())
        .replace("/*__PACKET_JS__*/", (HERE / "packets.js").read_text())
        .replace("/*__SEQUENCE_JS__*/", (HERE / "sequence.js").read_text())
        .replace("/*__JS__*/", (HERE / "terminals.js").read_text())
    )


def application() -> web.Application:
    html = page()

    @web.middleware
    async def local(request, handler):
        port = request.transport.get_extra_info("sockname")[1]
        if request.host != f"127.0.0.1:{port}":
            raise web.HTTPForbidden()
        return await handler(request)

    async def index(request: web.Request) -> web.Response:
        return web.Response(
            text=html,
            content_type="text/html",
            headers={
                "Cache-Control": "no-store",
                "X-Frame-Options": "DENY",
                "Content-Security-Policy": (
                    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; "
                    f"connect-src 'self' ws://{request.host}; img-src data:"
                ),
            },
        )

    async def close_tabs(app: web.Application) -> None:
        await asyncio.gather(*(ws.close() for ws in list(app[SOCKETS])))

    app = web.Application(middlewares=[local])
    app[SOCKETS] = set()
    app.on_shutdown.append(close_tabs)
    app.router.add_get("/", index)
    app.router.add_get("/session", session)
    return app


async def main(port: int) -> None:
    runner = web.AppRunner(application(), shutdown_timeout=12)
    await runner.setup()
    try:
        await web.TCPSite(runner, "127.0.0.1", port).start()
        print(f"http://127.0.0.1:{runner.addresses[0][1]}/", flush=True)
        await asyncio.Event().wait()
    finally:
        await runner.cleanup()


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--port", type=int, default=0)
    try:
        asyncio.run(main(cli.parse_args().port))
    except KeyboardInterrupt:
        pass
