"""Run the local Star Game Harbor deployment."""

import argparse
import asyncio
import os
from pathlib import Path

from .demo import demo
from .profile import ProfileOptions
from .service import play, serve


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m star_harbor", description="Star Game · 星港")
    parser.add_argument("command", choices=("demo", "serve", "play"), nargs="?", default="demo")
    parser.add_argument(
        "--port", type=int, default=8710, help="本机 Hub 端口，下一端口用于模型服务"
    )
    parser.add_argument("--interval", type=float, default=20, help="每隔多少秒有一班渡船靠岸")
    parser.add_argument("--data", type=Path, default=Path(".star-space"))
    parser.add_argument("--peers", type=Path, help="第三方 SWP 身份与目标许可的 TOML 配置")
    parser.add_argument(
        "--ac-port", type=int, help="启用 AC Profile 1，指定本机 Directory 管理端口"
    )
    parser.add_argument(
        "--no-residents", action="store_true", help="只运行岛屿和信箱，不启动内置居民"
    )
    parser.add_argument(
        "--link-only", action="store_true", help="只运行 Directory 和 Star Link，不启动 World"
    )
    parser.add_argument("--quic-port", type=int, help="同时开放 SWP 0.4 本机 UDP 端口")
    parser.add_argument(
        "--quic-encoding", choices=("json1", "pb1"), default="json1", help="QUIC 连接协商的编码"
    )
    source = parser.add_mutually_exclusive_group()
    source.add_argument("--openai", action="store_true", help="使用环境变量 OPENAI_API_KEY")
    source.add_argument("--openai-env", type=Path, help="只从指定文件读取 OPENAI_API_KEY")
    args = parser.parse_args()
    if (args.no_residents or args.link_only) and args.ac_port is None:
        parser.error("外部 AC 部署需要指定 --ac-port")
    if args.ac_port is not None and args.command != "serve":
        parser.error("--ac-port 仅适用于 serve")
    if (args.no_residents or args.link_only) and (args.openai or args.openai_env or args.peers):
        parser.error("此部署不启动内置模型或旧版静态角色")
    if (args.openai or args.openai_env is not None) and args.command != "serve":
        parser.error("OpenAI 选项仅用于 serve，demo 保持离线")
    if args.command == "demo":
        asyncio.run(demo())
    elif args.command == "serve":
        try:
            ac = None
            if args.ac_port is not None:
                ac = ProfileOptions(
                    os.environ.get("STAR_DIRECTORY_ADMIN_TOKEN", ""),
                    port=args.ac_port,
                    residents=not args.no_residents,
                    link_only=args.link_only,
                )
            asyncio.run(
                serve(
                    args.data,
                    args.port,
                    args.interval,
                    use_openai=args.openai,
                    openai_env=args.openai_env,
                    peers=args.peers,
                    ac=ac,
                    quic_port=args.quic_port,
                    quic_encoding=args.quic_encoding,
                )
            )
        except (OSError, ValueError) as exc:
            parser.error(str(exc))
    else:
        asyncio.run(play(args.port))


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
