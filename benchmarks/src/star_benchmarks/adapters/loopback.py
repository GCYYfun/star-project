"""Two isolated peers on a fresh SWP router, using a real local listener."""

from contextlib import asynccontextmanager
from pathlib import Path
from secrets import token_urlsafe

from star_gateway import HTTP, InteractionQUIC, gateway, router_app
from star_world_protocol import Client, Credential, Executor, Router, quic


@asynccontextmanager
async def loopback(binding: str, folder: Path, executor: Executor):
    if binding not in {"ws", "quic", "pb1"}:
        raise ValueError("Expected ws, quic or pb1")
    source = Credential("visitor", token_urlsafe(32), frozenset({"station"}))
    target = Credential("station", token_urlsafe(32), frozenset({"visitor"}))
    router = Router([source, target])
    if binding == "ws":
        listener = HTTP(router_app(router), 0)
    else:
        cert, key = quic.local_certificate(folder)
        encoding = quic.Encoding.PROTOBUF if binding == "pb1" else quic.Encoding.JSON
        listener = InteractionQUIC(router, 0, quic.ServerTLS(cert, key), encoding)

    async with gateway(swp=listener) as ports:
        port = ports["swp"]

        def peer(account: Credential, **options):
            auth = dict(identity=account.identity, token=account.token)
            if binding == "ws":
                return Client(f"ws://127.0.0.1:{port}/swp", **auth, **options)
            address = quic.Target("127.0.0.1", port, cert)
            return quic.Client(address, encoding=encoding, **auth, **options)

        async with peer(target, executor=executor), peer(source) as visitor:
            yield visitor
