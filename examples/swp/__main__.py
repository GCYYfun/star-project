"""Exercise Human, Agent and World through a temporary Star Gateway."""

import argparse
import asyncio
import json

from .run import MODES, run


async def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("mode", nargs="?", default="all", choices=(*MODES, "all"))
    cli.add_argument("--level", type=int, choices=range(1, 11), default=7)
    cli.add_argument("--json", action="store_true", help="Print one verified result per line")
    args = cli.parse_args()
    for mode in MODES if args.mode == "all" else [args.mode]:
        result = await run(mode, args.level)
        if args.json:
            print(json.dumps(result, ensure_ascii=False), flush=True)
        else:
            print(f"[{mode}] {' · '.join(result['protocols'])}")
            print("  Human → World    查看状态，直接写入被拒绝")
            print("  Human → Agent    " + " → ".join(result["progress"]))
            print("  Agent → World    操作回执与状态事件一致")
            print("  Agent → Human    " + result["report"]["text"])
            print("  重新连接          原回执已核对，世界只更新一次，会话已撤销", flush=True)


if __name__ == "__main__":
    asyncio.run(main())
