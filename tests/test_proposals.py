"""Consent belongs to the human. Only observable work changes the island."""

import asyncio
from contextlib import closing
from types import SimpleNamespace

import pytest
from aiohttp import ClientSession, CookieJar
from star_game import Player, Use, Walk, initiative, now_ms
from star_harbor.access import Member
from star_harbor.commands import submit
from star_harbor.society import Society
from star_model import Echo, Model
from star_world_protocol import ActionError, RejectAction

from tests.harbor_session import join, running, send


async def allow(player: Player, actor="ferryman"):
    await player.join("蓝藻")
    with pytest.raises(ActionError):
        await player.suggestions(actor, enabled=True)
    await send(player.peer, "link.meet", {}, actor)
    await send(player.peer, "link.contact", {"linked": True}, actor)
    assert not (await player.proposals()).enabled
    await player.suggestions(actor, enabled=True)
    while not (proposal := (await player.proposals()).proposal):
        await player.peer.next_event()
    return proposal


async def test_voluntary_offer_reviewed_in_link_then_actor_walks_and_opens(tmp_path):
    async with (
        asyncio.timeout(50),
        running(tmp_path, Model(Echo())) as (app, url),
        ClientSession(cookie_jar=CookieJar(unsafe=True)) as browser,
        ClientSession(cookie_jar=CookieJar(unsafe=True)) as stranger,
    ):
        async with await join(url, browser) as visitor:
            player = Player(visitor)
            offer = await allow(player)
            before = await player.sense()
            assert offer.resident == "ferryman" and offer.site == "shelter"
            assert not before.scene.projects[offer.site].planned
            assert offer.status == "pending"
            await send(visitor, "project.open", {"invitation": offer.id}, denied=True)
            await send(visitor, "project.suggest", {"permit": "x", "site": "bridge"}, denied=True)
        async with await join(url, stranger, "link") as other:
            profile = await send(other, "link.profile", {}, "inbox")
            assert not (await Player(other).proposals()).proposal
            assert offer.id not in str(profile)
            other_view = await send(other, "link.overview", {}, "inbox")
            assert offer.id not in str(other_view) and other_view["invitations"]["enabled"] == []
            with pytest.raises(ActionError):
                await Player(other).review(offer, accept=True)
        mind = app.inhabitants.minds[offer.resident]
        opened = asyncio.Event()
        reflect = mind.reflect

        def observe(turn):
            reflect(turn)
            if turn.call.name == "project.open" and turn.status == "completed":
                opened.set()

        mind.reflect = observe
        async with await join(url, browser, "link") as phone:
            phone_user = Player(phone)
            assert (await phone_user.proposals()).proposal == offer
            view = await send(phone, "link.overview", {}, "inbox")
            assert view["profile"]["id"] == before.self_id
            assert view["invitations"]["proposal"] == offer.model_dump()
            assert view["journey"] is None
            for _ in range(2):
                await phone_user.review(offer, accept=True, action_id="one-approval")
            assert (await phone_user.proposals()).proposal.status == "approved"
        # No human remains connected while the resident travels to the site.
        await opened.wait()
        assert app.port.island.project(offer.site).planned
        turns = mind.recent()
        assert any(t.key == "propose_shelter" and len(t.alternatives) >= 2 for t in turns)
        assert any(t.key == "visit_shelter" for t in turns)
        assert all(before.self_id not in t.model_dump_json() for t in turns)
        async with await join(url, browser) as visitor:
            profile = await send(visitor, "link.profile", {}, "inbox")
            assert profile["id"] == before.self_id and profile["pack"] == before.pack.model_dump()
            assert sum(line["mine"] and "一起建" in line["text"] for line in profile["lines"]) == 1
            assert any(w["site"] == offer.site for w in profile["commitments"])
            assert not (await Player(visitor).proposals()).proposal
            assert offer.id not in str(profile["activity"])


@pytest.mark.parametrize("decision", ["decline", "withdraw", "disable", "unlink", "raced"])
def test_decline_revocation_and_competing_player_prevent_late_start(tmp_path, decision):
    with closing(Society(tmp_path, Model(Echo()), 0, 8)) as app, app.db:
        owner = "traveller"
        actor = "keeper"
        source = SimpleNamespace(sender=actor)
        service = app.island.proposals
        app.directory.update(owner, actor, met=True, linked=True)
        service.preference(owner, actor, True)
        permit = service.opportunity(actor).permit
        offer = initiative.Suggest(permit=permit, site="bridge")
        service.suggest(source, offer)
        with pytest.raises(RejectAction):
            service.suggest(source, offer)
        request = service.read(owner).proposal
        start = initiative.Open(invitation=request.id)
        with pytest.raises(RejectAction):
            service.open(source, start)

        def review(accept):
            service.answer(
                owner, actor, initiative.Answer(invitation=request.id, accept=accept), "link"
            )

        review(decision != "decline")
        if decision != "decline":
            # The action is approved but the resident is not at the site yet.
            with pytest.raises(RejectAction, match="走近"):
                service.open(source, start)
            assert service.read(owner).proposal.status == "approved"
        if decision == "withdraw":
            review(False)
        elif decision == "disable":
            service.preference(owner, actor, False)
            service.preference(owner, actor, True)
        elif decision == "unlink":
            from star_link import ContactChange
            from star_world_protocol import Envelope

            event = Envelope.create(owner, actor, ContactChange(linked=False))
            assert not submit(app, Member(owner, "link"), event)
            assert not service.read(owner).enabled
        elif decision == "raced":
            world = app.port.island
            world.join(owner, "旅人", "human", now_ms())
            reached = world.walk(owner, Walk(target="bridge"), now_ms()).end
            world.use(owner, Use(site="bridge", verb="plan"), reached)
            service.started("bridge")
        assert not service.read(owner).proposal
        assert not service.opportunity(actor).permit
        with pytest.raises(RejectAction):
            service.open(source, start)
        assert app.port.island.project("bridge").planned == (decision == "raced")
        assert not app.island.parties.assignments(actor)


@pytest.mark.parametrize("participant", ["keeper", "ferryman"])
def test_revocation_stops_a_late_delivery_from_lead_and_helper(tmp_path, participant):
    """The walk was legitimate. The queued delivery arrives after contact was revoked."""
    with closing(Society(tmp_path, Model(Echo()), 0, 8)) as app, app.db:
        team = app.island.parties
        world = app.port.island
        start = now_ms() - 60_000
        world.join("builder", "旅人", "human", start)
        arrival = world.walk("builder", Walk(target="bridge"), start).end
        world.use("builder", Use(site="bridge", verb="plan"), arrival)
        app.directory.update("builder", "keeper", met=True, linked=True)
        assert not team.invite("builder", "keeper", "bridge")
        team.coordinate("keeper", "ferryman", "bridge", "invitation")
        team.answer("keeper", "ferryman", "invitation", True)

        arrival = world.walk(participant, Walk(target="pine"), start).end
        world.use(participant, Use(site="pine", verb="gather"), arrival)
        arrival = world.walk(participant, Walk(target="bridge"), arrival).end
        pack = world.sense(participant, arrival)
        before = world.project("bridge")
        assert pack.items.wood and "bridge" in team.assignments(participant)

        team.forget("builder", "keeper")
        delivery = Use(site="bridge", verb="build")
        with pytest.raises(RejectAction, match="约定"):
            app.island.use(SimpleNamespace(sender=participant), delivery)
        assert world.project("bridge") == before
        assert world.sense(participant, now_ms()).items == pack.items

        # A new invitation grants access again. This also checks the setup above really
        # reached the construction site with the right material.
        app.directory.update("builder", participant, met=True, linked=True)
        assert not team.invite("builder", participant, "bridge")
        app.island.use(SimpleNamespace(sender=participant), delivery)
        assert world.project("bridge").paid.wood > 0
