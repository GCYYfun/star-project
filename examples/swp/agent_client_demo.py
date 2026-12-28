"""3. A deterministic guide. Only the World can relay a conversation to it."""

from star_world_protocol import Action, AgentClient, Catalog, Executor, Receipt, RejectAction

if __package__:
    from . import demo_common as demo
else:
    import demo_common as demo


HELP = "Agent 就绪 · world move 0..6 | reply off/on | beacon off/on | quit"


async def main() -> None:
    enabled = {"reply": True, "beacon": True}

    def visible(sender, entry):
        return enabled["reply" if entry.spec["name"] == demo.REPLY.name else "beacon"]

    async def reply(action: Action, request: demo.Reply) -> Receipt:
        if action.sender != demo.WORLD:
            raise RejectAction("world_only")
        if not enabled["reply"]:
            raise RejectAction("guide_paused")
        print("[Agent] 收到 World 转交的请求", flush=True)
        text = request.text.strip()
        if text in ("你好", "hello"):
            return Receipt(text="你好，我是灯塔向导。")
        if text in ("请帮我点亮信标", "点亮信标"):
            text = "light 8"
        match text.split():
            case ["light", number] if number in {str(n) for n in range(1, 11)}:
                state = await demo.beacon.LIGHT.invoke(
                    peer, demo.WORLD, demo.beacon.Light(level=int(number)), intent="点亮信标"
                )
                return Receipt(text=f"信标已点亮，亮度 {state.level}。")
        return Receipt(text="我会回答「你好」，也可以执行「请帮我点亮信标」或「light 1..10」。")

    async def command(text: str) -> None:
        match text.split():
            case ["reply" | "beacon" as name, "off" | "on" as state]:
                enabled[name] = state == "on"
                sent = await peer.publish_capabilities()
                delta = sent.get(demo.WORLD)
                change = "capability.changed · " + demo.summary(delta) if delta else "无变化"
                print(f"[向导] {text} · {change}", flush=True)
            case ["world", "move", x]:
                result = await demo.MOVE.invoke(
                    peer, demo.WORLD, demo.Move(x=int(x)), intent="向导移动"
                )
                print(f"[World] {result.text}", flush=True)
            case _:
                print(HELP, flush=True)

    directory = demo.Directory()
    peer = demo.connect(
        AgentClient,
        executor=Executor(
            Catalog(tools=[demo.REPLY.bind(reply)], events=directory.events, visible=visible)
        ),
    )
    async with demo.visit(peer, directory):
        await demo.console(peer, HELP, command)


if __name__ == "__main__":
    demo.run(main)
