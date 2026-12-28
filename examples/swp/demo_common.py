"""Shared vocabulary, localhost setup and terminal I/O for the four QUIC examples."""

import asyncio
import json
import os
import sys
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from pathlib import Path

from pydantic import Field
from star_world_protocol import (
    ActionError,
    AgentClient,
    DeliveryError,
    Endpoint,
    HumanClient,
    Operation,
    OutcomeUnknown,
    Packet,
    Payload,
    Receipt,
    RemoteError,
    Topic,
    WorldClient,
    quic,
)

if __package__:
    from . import contracts as beacon
else:  # Also support running the four .py files directly.
    import contracts as beacon

HOME = Path(os.getenv("SWP_DEMO_DIR", Path(__file__).parent / ".star-space" / "swp-demo"))
WORLD, AGENT, HUMAN = "world", "agent", "human"


class Ref(Payload):
    name: str
    revision: str


class Negotiate(Payload):
    kind = "world.negotiate.v4"
    follow: list[Ref]


class Agreement(Payload):
    x: int = Field(ge=0, le=6)
    events: list[Ref]


def summary(delta: dict | None) -> str:
    if delta is None:
        return "已重新取得目录基线"
    changes = [
        sign + item["name"]
        for group, sign in (("added", "+"), ("removed", "−"))
        for items in delta[group].values()
        for item in items
    ]
    return f"v{delta['base_version']} → v{delta['version']} · " + "、".join(changes)


class Inspect(Payload):
    kind = "world.inspect.v1"


class Move(Payload):
    kind = "world.move.v1"
    x: int = Field(ge=0, le=6)


class Locate(Payload):
    kind = "beacon.locate.v1"


class Say(Payload):
    kind = "world.say.v1"
    text: str = Field(min_length=1, max_length=200)


class Reply(Say):
    kind = "guide.reply.v1"


BEACON_REF = Ref(name=beacon.CHANGED.name, revision=beacon.CHANGED.revision)
SUBSCRIPTION = Negotiate(follow=[BEACON_REF])
NEGOTIATE = Operation.of(
    Negotiate, Agreement, "Follow selected events while visible for this visit."
)
INSPECT = Operation.of(Inspect, Receipt, "Describe only what the observer can see.")
MOVE = Operation.of(Move, Receipt, "Walk to position x and look around.")
LOCATE = Operation.of(Locate, Receipt, "Locate the visible lighthouse without reading its beacon.")
SAY = Operation.of(Say, Receipt, "Speak to the nearby guide through the World.")
REPLY = Operation.of(Reply, Receipt, "Answer a request relayed by the World.")


def connect(role: type[WorldClient | AgentClient | HumanClient], **options) -> quic.Client:
    try:
        config = json.loads((HOME / f"{role.role}.json").read_text())
    except FileNotFoundError:
        raise SystemExit("找不到接入配置，请先启动 hub_demo.py。") from None
    client = role(
        identity=role.role,
        token=config["token"],
        endpoint=Endpoint(host="127.0.0.1", port=config["port"], protocol=quic.INTERACTION),
        ca_file=Path(config["ca"]),
    )
    return client.connect(capability_watch=True, **options)


def changed(packet: Packet, state: beacon.State) -> None:
    if packet.sender == WORLD:
        print(
            f"\n[事件] World → {packet.recipient}  beacon.changed  亮度 {state.level} · 版本 {state.revision}",
            flush=True,
        )


def report_checks(tools: list[Operation], topics: list[Topic], direction: str) -> None:
    """Local demo metadata, separate from the peer's public SWP catalog."""
    if os.environ.get("SWP_DEMO_PACKETS") == "1":
        checks = [[tool.name, tool.revision] for tool in tools]
        checks.extend([topic.name, topic.revision, direction] for topic in topics)
        print("@checked " + json.dumps(checks), flush=True)


class Directory:
    """The SDK owns observations. This adapter checks only the island's business contracts."""

    def __init__(self) -> None:
        self.events = [beacon.CHANGED.accepts(changed)]

    def verify(self, view: dict) -> None:
        tools = [NEGOTIATE, MOVE]
        if self.peer.identity == AGENT:
            tools.append(beacon.LIGHT)
        else:
            tools.append(INSPECT)
            names = {item["name"] for item in view["tools"]}
            tools.extend(tool for tool in (LOCATE, SAY) if tool.name in names)
        topics = [beacon.CHANGED] if beacon.CHANGED.spec("emits") in view["events"] else []
        if len(tools) != len(view["tools"]) or any(t.spec() not in view["tools"] for t in tools):
            raise ValueError("World 的工具契约不兼容。")
        if len(topics) != len(view["events"]):
            raise ValueError("World 的事件契约不兼容。")
        report_checks(tools, topics, "emits")

    def receive(self, sender: str, view: dict, delta: dict | None) -> None:
        self.verify(view)
        print(
            f"[增量] {sender} → {self.peer.identity}  capability.changed · {summary(delta)}",
            flush=True,
        )

    async def sync(self, peer: quic.Client) -> Agreement:
        self.peer = peer
        view = await peer.watch_capabilities(WORLD, self.receive)
        self.verify(view)
        names = "、".join(t["name"] for t in view["tools"] + view["events"])
        print(f"[协商] 我 → World  capability.watch · {names}", flush=True)
        agreed = await NEGOTIATE.invoke(peer, WORLD, SUBSCRIPTION, intent="关注可见范围内的信标")
        events = "、".join(e.name for e in agreed.events) or "暂无生效的业务事件"
        print(
            f"[协商] World → 我  双向协商完成 · x={agreed.x} · 目录 v{view['version']} · {events}",
            flush=True,
        )
        return agreed


@asynccontextmanager
async def visit(peer: quic.Client, directory: Directory) -> AsyncIterator[None]:
    async with peer:
        print("[接入] system.connect → Hub · QUIC 0.4 json1", flush=True)
        intro = await peer.join(WORLD)
        print(f"[入场] system.join → World · {intro}", flush=True)
        try:
            await directory.sync(peer)
            yield
        finally:
            if not peer.closed:
                await peer.leave(WORLD)
                print("[离场] system.leave → World", flush=True)


async def console(
    peer: quic.Client, help_text: str, command: Callable[[str], Awaitable[None]]
) -> None:
    """Keep the QUIC event loop free to handle incoming messages while waiting for input."""
    print(help_text, flush=True)
    reader = asyncio.StreamReader()
    transport, _ = await asyncio.get_running_loop().connect_read_pipe(
        lambda: asyncio.StreamReaderProtocol(reader), sys.stdin
    )
    closed = asyncio.create_task(peer.wait_closed())
    try:
        while not peer.closed:
            if sys.stdin.isatty():
                print(f"{peer.identity}> ", end="", flush=True)
            line = asyncio.create_task(reader.readline())
            await asyncio.wait((line, closed), return_when=asyncio.FIRST_COMPLETED)
            if closed.done():
                line.cancel()
                break
            raw = line.result()
            if not raw:
                if peer.identity == WORLD:
                    await closed  # A World without a terminal still serves peers.
                break
            text = raw.decode().strip()
            if text in ("exit", "quit"):
                break
            try:
                if text in ("", "help"):
                    print(help_text, flush=True)
                else:
                    await command(text)
            except ActionError as exc:
                print(f"[{exc.status}] {exc}", flush=True)
            except RemoteError as exc:
                print(f"[查询失败] {exc}", flush=True)
            except OutcomeUnknown:
                print("[未知] 未确认结果，请先查询状态。", flush=True)
            except DeliveryError as exc:
                print(f"[未送达] {exc}", flush=True)
            except ValueError:
                print(help_text, flush=True)
    finally:
        closed.cancel()
        transport.close()


def run(main: Callable[[], Awaitable[None]]) -> None:
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
    except (OSError, RemoteError) as exc:
        raise SystemExit(f"接入或通信失败 ({exc})，请检查 Hub、World 的启动顺序。") from None
