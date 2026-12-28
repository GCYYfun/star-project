"""Exercise cross-surface journeys as an untrusted human and an autonomous guide."""

import asyncio

from aiohttp import ClientSession, CookieJar
from star_game import FINDINGS, SITES
from star_model import Choice, Echo, Model

from tests.harbor_session import join, running, send, walk_to


async def route(peer):
    return (await send(peer, "link.journey", {}, "inbox"))["journey"]


async def choose_guide(peer):
    await send(peer, "world.join", {"name": "灯芯"})
    await walk_to(peer, "ferryman")
    await send(peer, "link.meet", {}, "ferryman")
    await send(peer, "resident.explore", {}, "ferryman", denied=True)
    await send(peer, "link.contact", {"linked": True}, "ferryman")


async def test_guide_selects_real_destination_and_remote_followup_requires_a_visit(tmp_path):
    class Picker:
        async def decide(self, request):
            choice = (
                "guide_marker" if "guide_marker" in request.choices else next(iter(request.choices))
            )
            return Choice(value=choice, confidence=0.94)

    async with (
        asyncio.timeout(32),
        running(tmp_path, Model(Echo(), Picker())) as (society, url),
        ClientSession(cookie_jar=CookieJar(unsafe=True)) as http,
    ):
        async with await join(url, http) as player:
            await choose_guide(player)
            await send(player, "resident.explore", {}, "ferryman", action_id="route1")
            await send(player, "resident.explore", {}, "ferryman", action_id="route1")
            await send(player, "resident.duties", {}, denied=True, revision="2")
            trip = await route(player)
            await send(player, "outing.arrive", {"journey": trip["id"]}, denied=True)
            await send(
                player, "outing.choose", {"journey": trip["id"], "site": "ruin"}, denied=True
            )
            before = await send(player, "world.sense", {})
        async with await join(url, http, "link") as phone:
            while await route(phone):
                await phone.next_event()
            profile = await send(phone, "link.profile", {}, "inbox")
            assert profile["id"] == before["self_id"]
            assert sum(m["mine"] for m in profile["lines"]) == 1
            assert FINDINGS["marker"] in profile["lines"][-1]["text"]
            assert "我先去" in profile["lines"][-1]["text"]
            turns = society.inhabitants.minds["ferryman"].recent(10)
            assert any(t.key == "guide_marker" and t.source == "model" for t in turns)
            assert any(t.call.name == "outing.arrive" and t.status == "completed" for t in turns)
        async with await join(url, http) as player:
            after = await send(player, "world.sense", {})
            assert after["pack"] == before["pack"]


async def test_natural_invitation_meet_on_foot_and_remember_in_link(tmp_path):
    async with (
        asyncio.timeout(29),
        running(tmp_path, Model(Echo())) as (_, url),
        ClientSession(cookie_jar=CookieJar(unsafe=True)) as http,
    ):
        async with await join(url, http) as player:
            await choose_guide(player)
            await send(player, "link.say", {"text": "一起去探险吧，你来选地方！"}, "ferryman")
            while not (trip := await route(player)) or not trip["site"]:
                await player.next_event()
            site = trip["site"]
            await walk_to(player, site)
            await send(player, "world.use", {"site": site, "verb": "inspect"})
            while await route(player):
                await player.next_event()
            assert site in (await send(player, "world.sense", {}))["pack"]["found"]
        async with await join(url, http, "link") as phone:
            profile = await send(phone, "link.profile", {}, "inbox")
            assert f"在{SITES[site].name}一起找到" in profile["lines"][-1]["text"]
            assert sum(m["mine"] for m in profile["lines"]) == 1
            await send(phone, "link.say", {"text": "还记得我们找到了什么线索？"}, "ferryman")
            while (profile := await send(phone, "link.profile", {}, "inbox"))["pending"]:
                await phone.next_event()
            assert profile["lines"][-1]["text"] == (
                f"记得。那次我们在{SITES[site].name}一起调查。" + FINDINGS[site]
            )


async def test_unlink_and_withdraw_revoke_only_the_right_invitation(tmp_path):
    async with (
        asyncio.timeout(35),
        running(tmp_path, Model(Echo())) as (_, url),
        ClientSession(cookie_jar=CookieJar(unsafe=True)) as http,
        ClientSession(cookie_jar=CookieJar(unsafe=True)) as guest,
        await join(url, http) as player,
        await join(url, guest) as other,
    ):
        await choose_guide(player)
        await choose_guide(other)
        await send(player, "resident.explore", {}, "ferryman")
        request = {"journey": (await route(player))["id"]}
        assert not await route(other)
        await send(other, "resident.withdraw", request, "ferryman", denied=True)
        await send(other, "resident.explore", {}, "ferryman", denied=True)
        await send(player, "resident.withdraw", request, "ferryman")
        assert not await route(player)
        await send(other, "resident.explore", {}, "ferryman")
        await send(other, "resident.withdraw", request, "ferryman", denied=True)
        await send(other, "link.contact", {"linked": False}, "ferryman")
        assert not await route(other)
