import asyncio

import pytest
from aiohttp.test_utils import TestServer
from star_gateway.mailbox import Grant, hub_app
from star_world_protocol import Envelope, Payload
from star_world_protocol.mailbox import Hub, RouteError, connect


class Ping(Payload):
    kind = "test.ping.v1"


@pytest.fixture
async def url():
    tokens = {"alice": Grant("a", frozenset({"b"})), "bob": Grant("b", frozenset({"a"}))}
    with Hub() as hub:
        async with TestServer(hub_app(hub, tokens)) as server:
            yield str(server.make_url("/swp").with_scheme("ws"))


async def test_route_access_and_ack(url):
    async with asyncio.timeout(4), connect(url, "alice") as a, connect(url, "bob") as b:
        for target in [Envelope.create("b", "a", Ping()), Envelope.create("a", "c", Ping())]:
            with pytest.raises(RouteError, match="forbidden"):
                await a.send(target)
        first, second = await asyncio.gather(a.emit("b", Ping()), b.emit("a", Ping()))
        assert await a.receive() == second
        assert await b.receive() == first
        with pytest.raises(RouteError, match="unknown_delivery"):
            await a.ack(first)
        await a.ack(second)
        await b.ack(first)


async def test_bad_credential_and_duplicate_session(url):
    for token, error in [("wrong", "unauthorized"), ("alice", "already_connected")]:
        async with connect(url, "alice"):
            with pytest.raises(RouteError, match=error):
                async with connect(url, token):
                    pytest.fail("unexpected connection")


async def test_redelivery_before_ack(url):
    async with asyncio.timeout(4), connect(url, "alice") as a:
        original = await a.emit("b", Ping())
        async with connect(url, "bob") as b:
            assert await b.receive() == original
        async with connect(url, "bob") as other:
            assert await other.receive() == original
            await other.ack(original)
