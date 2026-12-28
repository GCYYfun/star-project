"""1. A loopback QUIC JSON router. The Hub knows nothing about positions or dialogue."""

import asyncio
import json
import os
from pathlib import Path
from secrets import token_urlsafe
from tempfile import TemporaryDirectory

from star_world_protocol import Credential, Hub, Packet, quic

if __package__:
    from . import demo_common as demo
else:
    import demo_common as demo


def presence(identity: str, online: bool) -> None:
    print(f"[Hub] {identity} {'已连接' if online else '已断开'}", flush=True)


def show_hop(source: str, target: str, envelope: dict) -> None:
    # A separate record type on the private pipe, never a terminal log line.
    hop = json.dumps([source, target, envelope], ensure_ascii=False, separators=(",", ":"))
    print("@swp " + hop, flush=True)


class DemoHub(Hub):
    def forward(self, port, packet: Packet, raw: str | bytes) -> None:
        super().forward(port, packet, raw)
        # Show routing metadata only. Never print credentials, arguments or replies.
        if packet.verb in ("action", "event", "changed"):
            method = "capability.changed" if packet.verb == "changed" else packet.content["name"]
            print(
                f"[路由] {packet.sender} → {packet.recipient}  {method}",
                flush=True,
            )


async def main() -> None:
    roles = {demo.WORLD, demo.AGENT, demo.HUMAN}
    keys = {name: token_urlsafe(32) for name in roles}
    # All three peers are mutually routable, even when they are too far apart to talk.
    hub = DemoHub(
        [Credential(name, keys[name], frozenset(roles - {name})) for name in roles],
        presence=presence,
    )
    demo.HOME.mkdir(mode=0o700, parents=True, exist_ok=True)
    with TemporaryDirectory(dir=demo.HOME) as folder:
        cert, key = quic.local_certificate(Path(folder))
        port = int(os.getenv("SWP_DEMO_PORT", "18724"))
        async with quic.listen(
            hub,
            "127.0.0.1",
            port,
            tls=quic.ServerTLS(cert, key),
            encoding=quic.Encoding.JSON,
            on_json_hop=show_hop if os.environ.get("SWP_DEMO_PACKETS") == "1" else None,
        ) as bound:
            try:
                for name, token in keys.items():
                    path = demo.HOME / f"{name}.json"
                    config = {"port": bound, "ca": str(cert), "token": token}
                    private = Path(folder) / path.name
                    private.write_text(json.dumps(config))
                    private.chmod(0o600)
                    private.replace(path)
                print(f"[Hub] QUIC 0.4 json1 · 127.0.0.1:{bound} · 等待 World", flush=True)
                await asyncio.Event().wait()
            finally:
                for name in roles:
                    (demo.HOME / f"{name}.json").unlink(missing_ok=True)


if __name__ == "__main__":
    demo.run(main)
