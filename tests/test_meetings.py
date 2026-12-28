"""A genuine encounter needs a current route, proximity and an active game session."""

import asyncio

import pytest
from aiohttp import ClientSession, CookieJar
from star_game import Player, Walk
from star_harbor.accounts import Accounts
from star_harbor.meetings import Visitor
from star_harbor.signals import Signals
from star_link import Contacts
from star_model import Echo, Model

from tests.harbor_session import join, running, send


async def overview(peer):
    return await send(peer, "link.overview", {}, "inbox")


async def test_world_delivers_the_greeting_even_if_the_client_does_no_more_work(tmp_path):
    async with (
        asyncio.timeout(14),
        running(tmp_path, Model(Echo())) as (_, url),
        ClientSession(cookie_jar=CookieJar(unsafe=True)) as browser,
        await join(url, browser) as human,
        await join(url, browser, "link") as portal,
    ):
        player = Player(human)
        await player.join("夏至")
        visit = await player.approach("keeper", action_id="see-keeper")
        assert await player.approach("keeper", action_id="see-keeper") == visit
        assert visit.route.end > visit.route.start
        while True:
            signal = await human.next_event()
            if signal.sender == "inbox" and signal.content["name"] == "link.changed":
                if (await overview(human))["meeting"]["status"] == "met":
                    break
        local = await overview(human)
        assert local["meeting"] == {"resident": "keeper", "ticket": visit.ticket, "status": "met"}
        assert (await overview(portal))["meeting"] is None
        lines = (await Contacts(portal).history("keeper")).lines
        assert len(lines) == 1 and "夏至" in lines[0].text
        assert await player.approach("keeper", action_id="see-keeper") == visit
        await player.walk(Walk(stop=True))
        assert (await overview(human))["meeting"] == local["meeting"]
        assert (await Contacts(human).history("keeper")).lines == lines


@pytest.mark.parametrize("interrupt", ["turn", "exit"])
async def test_changing_destination_or_leaving_does_not_grant_a_meeting(
    tmp_path, interrupt, monkeypatch
):
    # Only an interruption before admission invalidates a trip. A round trip
    # to the client can outlast the walk, so order these two events explicitly.
    interrupted = asyncio.Event()
    plan = Signals.world_plan
    departed = asyncio.Event()
    presence = Accounts.presence

    async def after_interrupt(self, job):
        if job.event.kind == Visitor.kind:
            await interrupted.wait()
        return await plan(self, job)

    def track_departure(self, peer, online):
        presence(self, peer, online)
        if not online and peer.startswith("game."):
            departed.set()

    monkeypatch.setattr(Signals, "world_plan", after_interrupt)
    monkeypatch.setattr(Accounts, "presence", track_departure)
    async with (
        asyncio.timeout(16),
        running(tmp_path, Model(Echo())) as (app, url),
        ClientSession(cookie_jar=CookieJar(unsafe=True)) as browser,
        await join(url, browser, "link") as portal,
    ):
        arrived = asyncio.Event()
        original = app.island.meetings.arrive

        def observe(visit):
            original(visit)
            arrived.set()

        received = asyncio.Event()
        admit = app.island.meetings.receive

        def notify(actor, visit):
            admit(actor, visit)
            received.set()

        app.island.meetings.receive = notify
        app.island.meetings.arrive = observe
        async with await join(url, browser) as human:
            player = Player(human)
            await player.join("雨水")
            owner = (await overview(human))["profile"]["id"]
            visit = await player.approach("keeper")
            current = app.island.meetings.read(owner, human.identity)
            assert current.ticket == visit.ticket and current.status == "travelling"
            if interrupt == "turn":
                await player.walk(Walk(stop=True))
                assert not arrived.is_set()
                interrupted.set()
                await arrived.wait()
                assert (await overview(human))["meeting"]["status"] == "missed"
        if interrupt == "exit":
            await departed.wait()
            assert human.identity not in app.accounts.viewers("game")
            assert not arrived.is_set()
            interrupted.set()
            await arrived.wait()
            await received.wait()
            assert app.island.meetings.read(owner, human.identity).status == "missed"
        assert not (await Contacts(portal).history("keeper")).lines
        assert not app.directory.relation(owner, "keeper").met
