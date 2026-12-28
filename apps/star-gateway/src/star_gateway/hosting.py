"""Explicit listener ownership. A failed bind unwinds every successful bind."""

from collections.abc import AsyncIterator
from contextlib import AsyncExitStack, asynccontextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol

from aiohttp import web
from star_world_protocol import Router, quic


def mount_site(app: web.Application, prefix: str, directory: Path | None) -> None:
    if directory is None or not (directory / "index.html").is_file():
        return

    async def home(request: web.Request):
        return web.FileResponse(directory / "index.html")

    if prefix != "/":

        async def redirect(request: web.Request):
            raise web.HTTPFound(location=prefix)

        app.router.add_get(prefix.rstrip("/"), redirect)
    app.router.add_get(prefix, home)
    app.router.add_static(prefix, directory)


@asynccontextmanager
async def listen(app: web.Application, port: int, *, host="127.0.0.1") -> AsyncIterator[int]:
    runner = web.AppRunner(app, shutdown_timeout=3)
    await runner.setup()
    try:
        await web.TCPSite(runner, host, port).start()
        yield runner.addresses[0][1]
    finally:
        await runner.cleanup()


class Listener(Protocol):
    def open(self, host: str): ...


@dataclass(frozen=True)
class HTTP:
    app: web.Application
    port: int

    def open(self, host: str):
        return listen(self.app, self.port, host=host)


@dataclass(frozen=True)
class InteractionQUIC:
    router: Router
    port: int
    tls: quic.ServerTLS
    encoding: quic.Encoding = quic.Encoding.JSON

    def open(self, host: str):
        return quic.listen(self.router, host, self.port, tls=self.tls, encoding=self.encoding)


@dataclass(frozen=True)
class ObservationQUIC:
    collector: quic.Collector
    port: int
    tls: quic.ServerTLS

    def open(self, host: str):
        return self.collector.listen(host, self.port, self.tls)


@asynccontextmanager
async def gateway(*, host="127.0.0.1", **listeners: Listener) -> AsyncIterator[dict[str, int]]:
    """Start exactly the configured services. Yield only once every bind succeeded."""
    if not listeners:
        raise ValueError("No gateway listeners configured")
    async with AsyncExitStack() as stack:
        bound = {}
        for name, listener in listeners.items():
            bound[name] = await stack.enter_async_context(listener.open(host))
        yield bound
