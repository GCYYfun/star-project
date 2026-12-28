"""No model prompt or local game query can substitute for an accepted world action."""

import asyncio

from aiohttp import ClientSession, CookieJar
from star_model import Choice, Echo, Model

from tests.harbor_session import join, running, send, walk_to


async def test_no_human_and_model_choice_reaches_world_via_public_sdk(tmp_path):
    class Picker:
        async def decide(self, request):
            assert len(request.choices) >= 2
            return Choice(value=next(k for k in request.choices if "berries" in k), confidence=0.94)

    async with asyncio.timeout(16), running(tmp_path, Model(Echo(), Picker())) as (society, _):
        while True:
            turns = [t for mind in society.inhabitants.minds.values() for t in mind.recent()]
            if any(t.call.name == "world.use" and t.status == "completed" for t in turns):
                break
            await asyncio.sleep(0.05)
        assert not society.accounts.online
        assert society.db.execute("SELECT count(*) FROM residents").fetchone()[0] == 0
        for actor, mind in society.inhabitants.minds.items():
            first = next(t for t in mind.recent() if t.source == "model")
            assert first.call.params["target"] == "berries"
            assert first.status == "completed" and len(first.alternatives) > 1
            assert mind.calls_today == 1
            assert society.db.execute(
                "SELECT 1 FROM swp_receipts WHERE source=? AND destination='world' AND action=?",
                (actor, first.ticket),
            ).fetchone()
        assert society.port.island.scene(set(), 0).facts


async def test_public_scene_private_inventory_and_server_rules(tmp_path):
    async with (
        asyncio.timeout(10),
        running(tmp_path, Model(Echo())) as (society, url),
        ClientSession(cookie_jar=CookieJar(unsafe=True)) as http,
        await join(url, http) as player,
    ):
        public = await send(player, "world.look", {})
        assert all(actor["role"] == "agent" for actor in public["actors"])
        assert "pack" not in public
        await send(player, "world.sense", {}, denied=True)
        await send(player, "world.join", {"name": "星沙"})
        await send(player, "world.use", {"site": "pine", "verb": "gather"}, denied=True)
        first = await send(player, "world.sense", {})
        assert len(first["scene"]["actors"]) == 3
        assert first["pack"]["energy"] == 8
        await send(player, "world.walk", {"target": "ruin"}, denied=True)
        motion = await send(player, "world.walk", {"target": "pine"})
        route = motion["route"]
        await asyncio.sleep((route["end"] - route["start"]) / 1000 + 0.06)
        for _ in range(2):
            await send(player, "world.use", {"site": "pine", "verb": "gather"}, action_id="wood1")
        second = await send(player, "world.sense", {})
        assert second["pack"]["items"]["wood"] == 2 and second["pack"]["energy"] == 7
        assert "items" not in str(second["scene"]) and "pause_until" not in str(second["scene"])
        assert second["scene"]["ready"]["pine"] > second["scene"]["now"]
        while (event := await player.next_event()).content["name"] != "world.scene":
            pass
        assert event.sender == "world"
        assert "pack" not in event.content["data"]
        async with await join(url, http, "link") as link:
            own = await send(link, "link.profile", {}, actor="inbox")
            assert own["pack"] == second["pack"]


async def test_build_together_while_human_is_offline_and_resume_in_link(tmp_path):
    async with asyncio.timeout(75), ClientSession(cookie_jar=CookieJar(unsafe=True)) as http:
        async with running(tmp_path, Model(Echo())) as (society, url):
            async with await join(url, http) as player:
                await send(player, "world.join", {"name": "渡鸥"})
                await send(player, "link.meet", {}, "ferryman")
                await send(player, "link.contact", {"linked": True}, "ferryman")
                await walk_to(player, "pine")
                await send(player, "world.use", {"site": "pine", "verb": "gather"})
                await walk_to(player, "bridge")
                await send(player, "world.use", {"site": "bridge", "verb": "plan"})
                await send(player, "world.use", {"site": "bridge", "verb": "build"})
                before = await send(player, "world.sense", {})
                assert before["scene"]["projects"]["bridge"]["paid"]["wood"] == 2
            async with await join(url, http, "link") as link:
                await send(link, "resident.help", {"site": "bridge"}, "ferryman")
                profile = await send(link, "link.profile", {}, "inbox")
                assert profile["commitments"][0]["site"] == "bridge"
                public = await send(link, "resident.journal", {}, "ferryman")
                assert set(public) == {"forecasts"}
                for plan in public["forecasts"]:
                    assert set(plan) == {"time", "goal", "done", "total", "following", "continued"}
                    assert plan["done"] < plan["total"]
        # Restart with nobody present. Both residents can see an invitation to help
        # but the colleague never receives the private conversation or owner.
        async with running(tmp_path, Model(Echo())) as (society, url):
            while True:
                progress = society.port.island.project("bridge")
                if progress.completed:
                    break
                await asyncio.sleep(0.25)
            assert not society.accounts.online
            assert any(
                t.call.name == "resident.coordinate" and t.status == "completed"
                for t in society.inhabitants.minds["ferryman"].recent(50)
            )
            async with await join(url, http, "link") as phone:
                profile = await send(phone, "link.profile", {}, "inbox")
                assert profile["id"] == before["self_id"]
                assert not profile["commitments"]
                assert any(
                    "过桥" in line["text"] and line["source"] == "system"
                    for line in profile["lines"]
                )
                await send(phone, "link.say", {"text": "我们约好的桥修得怎么样了？"}, "ferryman")
                while True:
                    profile = await send(phone, "link.profile", {}, "inbox")
                    if not profile["pending"]:
                        break
                    await asyncio.sleep(0.06)
                assert "完工" in profile["lines"][-1]["text"]
            async with await join(url, http) as returning:
                await walk_to(returning, "ruin")
                item = await send(returning, "world.use", {"site": "ruin", "verb": "inspect"})
                assert "潮汐" in item["text"]
