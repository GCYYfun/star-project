"""4. Walk, inspect and speak. The Human addresses only the World."""

from star_world_protocol import HumanClient

if __package__:
    from . import demo_common as demo
else:
    import demo_common as demo

HELP = "world inspect | world move 0..6 | world locate | agent 你好 | agent 请帮我点亮信标 | agent light 1..10 | quit"


async def main() -> None:
    directory = demo.Directory()
    peer = demo.connect(HumanClient, events=directory.events)

    async def command(text: str) -> None:
        match text.split():
            case ["world", "inspect"]:
                result = await demo.INSPECT.invoke(peer, demo.WORLD, demo.Inspect(), intent="观察")
            case ["world", "move", x]:
                result = await demo.MOVE.invoke(
                    peer, demo.WORLD, demo.Move(x=int(x)), intent="移动"
                )
            case ["world", "locate"]:
                result = await demo.LOCATE.invoke(
                    peer, demo.WORLD, demo.Locate(), intent="定位灯塔"
                )
            case ["agent", *words] if words:
                result = await demo.SAY.invoke(
                    peer, demo.WORLD, demo.Say(text=" ".join(words)), intent="与附近的向导交谈"
                )
                print(f"[Agent 经 World] {result.text}", flush=True)
                return
            case _:
                print(HELP, flush=True)
                return
        print(f"[World] {result.text}", flush=True)

    async with demo.visit(peer, directory):
        await command("world inspect")
        await demo.console(peer, HELP, command)


if __name__ == "__main__":
    demo.run(main)
