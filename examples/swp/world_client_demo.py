"""2. The World owns membership, perception, dialogue and the beacon at x=0."""

import asyncio

from star_world_protocol import (
    Action,
    Catalog,
    Event,
    Executor,
    Receipt,
    RejectAction,
    Tool,
    WorldClient,
    quic,
)

if __package__:
    from . import demo_common as demo
else:
    import demo_common as demo

RADIUS = 2
SIGHT = 4
SPAWN = {demo.AGENT: 0, demo.HUMAN: 6}
HELP = "World 就绪 · 输入 light 1..10 改变亮度，或 quit 退出"


class Island:
    def __init__(self) -> None:
        self.positions: dict[str, int] = {}  # Only negotiated members have a position.
        self.follow_beacon: set[str] = set()
        self.pending: set[asyncio.Task] = set()
        self.state = demo.beacon.State(level=0, revision=0)
        catalog = Catalog(
            tools=[
                demo.NEGOTIATE.bind(self.negotiate),
                demo.INSPECT.bind(self.inspect),
                demo.MOVE.bind(self.move),
                demo.LOCATE.bind(self.locate),
                demo.SAY.bind(self.say),
                demo.beacon.LIGHT.bind(self.light),
            ],
            events=[demo.beacon.CHANGED.emits()],
            visible=self.visible,
        )
        self.peer = demo.connect(
            WorldClient,
            membership=quic.Membership(
                "欢迎来到雾岛。", allow=SPAWN.__contains__, on_change=self.membership
            ),
            executor=Executor(catalog),
        )

    def visible(self, name: str, entry: Tool | Event) -> bool:
        if name not in self.peer.membership.members:
            return False
        # Use the authenticated sender and World position, never client.type or client claims.
        x = self.positions.get(name, SPAWN[name])
        match entry.spec["name"]:
            case "world.negotiate" | "world.move":
                return True
            case "beacon.light":
                return name == demo.AGENT
            case "beacon.changed":
                return x <= RADIUS
            case "world.inspect":
                return name == demo.HUMAN
            case "beacon.locate":
                return name == demo.HUMAN and x <= SIGHT
            case "world.say":
                return name == demo.HUMAN and self.near_guide(x)
        return False

    def offers(self, name: str, group: str, spec: dict) -> bool:
        view = self.peer.watched_capabilities(name)
        return view is not None and spec in view[group]

    def accepts_beacon(self, name: str) -> bool:
        return self.offers(name, "events", demo.beacon.CHANGED.spec("accepts"))

    def guide_ready(self) -> bool:
        return demo.AGENT in self.positions and self.offers(demo.AGENT, "tools", demo.REPLY.spec())

    async def publish(self, reason: str) -> None:
        updates = await self.peer.publish_capabilities()
        for name, delta in updates.items():
            print(f"[目录] World → {name}  capability.changed · {demo.summary(delta)}", flush=True)
        print(f"[World] {reason} · 目录更新 → {', '.join(updates) or '无人'}", flush=True)

    def schedule_publish(self, reason: str) -> None:
        # Membership and observation callbacks run synchronously on the receive path.
        task = asyncio.create_task(self.publish(reason))
        self.pending.add(task)
        task.add_done_callback(self.pending.discard)

    def changed(self, sender: str, view: dict, delta: dict | None) -> None:
        if sender not in self.positions:
            return
        guide = sender == demo.AGENT and self.guide_ready()
        topics = [demo.beacon.CHANGED] if self.accepts_beacon(sender) else []
        demo.report_checks([demo.REPLY] if guide else [], topics, "accepts")
        print(f"[增量] {sender} → World  capability.changed · {demo.summary(delta)}", flush=True)
        self.schedule_publish(f"已核对 {sender} 的目录")

    def membership(self, name: str, joined: bool) -> None:
        if not joined:
            self.positions.pop(name, None)
            self.follow_beacon.discard(name)
            self.schedule_publish(f"{name} 离场")
        print(f"[World] {name} {'system.join' if joined else 'system.leave'}", flush=True)

    async def negotiate(self, action: Action, request: demo.Negotiate) -> demo.Agreement:
        name = action.sender
        if request.follow not in ([], demo.SUBSCRIPTION.follow):
            raise RejectAction("unsupported_subscription")
        catalog = await self.peer.watch_capabilities(name, self.changed)
        topics = []
        if demo.BEACON_REF in request.follow:
            topics.append(demo.beacon.CHANGED)
        for topic in topics:
            if topic.spec("accepts") not in catalog["events"]:
                raise RejectAction(f"{topic.name}_required")
        tools = [demo.REPLY] if name == demo.AGENT else []
        if tools and demo.REPLY.spec() not in catalog["tools"]:
            raise RejectAction("guide_reply_required")
        if name not in self.peer.membership.members:
            raise RejectAction("not_joined")
        x = self.positions.setdefault(name, SPAWN[name])
        if demo.BEACON_REF in request.follow:
            self.follow_beacon.add(name)
        else:
            self.follow_beacon.discard(name)
        active = request.follow if x <= RADIUS else []
        demo.report_checks(tools, topics, "accepts")
        confirmed = "、".join([t.name + " (accepts)" for t in topics] + [t.name for t in tools])
        print(f"[协商] World → {name}  capability.watch · 确认 {confirmed} · x={x}", flush=True)
        await self.publish(f"{name} 入场")
        return demo.Agreement(events=active, x=x)

    def position(self, name: str) -> int:
        if name not in self.positions:
            raise RejectAction("negotiation_required")
        return self.positions[name]

    def near_guide(self, x: int) -> bool:
        return self.guide_ready() and abs(x - self.positions[demo.AGENT]) <= RADIUS

    def can_talk(self) -> bool:
        return demo.HUMAN in self.positions and self.near_guide(self.positions[demo.HUMAN])

    def view(self, name: str) -> Receipt:
        x = self.position(name)
        if x > SIGHT:
            scene = "海雾很浓，向 x=0 方向走走。"
        elif x > RADIUS:
            scene = "雾中看见灯塔的轮廓。"
        else:
            scene = f"信标亮度 {self.state.level} · 版本 {self.state.revision}"
        if self.can_talk():
            other = "Agent" if name == demo.HUMAN else "Human"
            scene += f" · 附近有 {other}，可以交谈。"
        return Receipt(text=f"x={x} · {scene}")

    def inspect(self, action: Action, request: demo.Inspect) -> Receipt:
        if action.sender != demo.HUMAN:
            raise RejectAction("visitor_required")
        return self.view(action.sender)

    def locate(self, action: Action, request: demo.Locate) -> Receipt:
        x = self.position(action.sender)
        if action.sender != demo.HUMAN or x > SIGHT:
            raise RejectAction("lighthouse_not_visible")
        return Receipt(text=f"灯塔位于 x=0，距离 {x} 格。")

    async def move(self, action: Action, request: demo.Move) -> Receipt:
        self.position(action.sender)
        self.positions[action.sender] = request.x
        result = self.view(action.sender)
        await self.publish(f"{action.sender} 移动到 x={request.x}")
        return result

    async def say(self, action: Action, request: demo.Say) -> Receipt:
        self.position(action.sender)
        if not self.guide_ready() and demo.AGENT in self.positions:
            print("[World] 拒绝转交 · 向导暂停回复", flush=True)
            raise RejectAction("向导暂停回复")
        if action.sender != demo.HUMAN or not self.can_talk():
            print("[World] 拒绝转交 · 附近没有可交谈的对象", flush=True)
            raise RejectAction("附近没有可交谈的对象")
        print("[World] 允许交谈 · Human → World → Agent", flush=True)
        answer = await demo.REPLY.invoke(
            self.peer, demo.AGENT, demo.Reply(text=request.text), intent="转交附近的请求"
        )
        if not self.can_talk():
            raise RejectAction("已离开交谈范围")
        return answer

    async def change(self, level: int) -> demo.beacon.State:
        state = demo.beacon.State(level=level, revision=self.state.revision + 1)
        self.state = state
        recipients = [
            name
            for name, x in self.positions.items()
            if name in self.follow_beacon and x <= RADIUS and self.accepts_beacon(name)
        ]
        for name in recipients:
            await demo.beacon.CHANGED.emit(self.peer, name, state)
        print(
            f"[World] beacon.changed 亮度 {level} → {', '.join(recipients) or '无人'}", flush=True
        )
        return state

    async def light(self, action: Action, request: demo.beacon.Light) -> demo.beacon.State:
        self.position(action.sender)
        if action.sender != demo.AGENT:
            raise RejectAction("operator_required")
        return await self.change(request.level)

    async def command(self, text: str) -> None:
        match text.split():
            case ["light", number] if 1 <= int(number) <= 10:
                await self.change(int(number))
            case _:
                print(HELP, flush=True)


async def main() -> None:
    world = Island()
    async with world.peer:
        print("[接入] World → Hub · system.connect · QUIC 0.4 json1", flush=True)
        await demo.console(world.peer, HELP, world.command)


if __name__ == "__main__":
    demo.run(main)
