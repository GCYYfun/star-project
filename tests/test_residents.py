"""Exercise the same HTTP session, SWP actions and live workers as the two web apps."""

import asyncio
from contextlib import asynccontextmanager

import pytest
from aiohttp import ClientSession, CookieJar
from star_game import Join, Lantern, Player, Reminder
from star_harbor.cast import Ask, FollowLight
from star_harbor.network import connected, network
from star_harbor.port import Port, Voyage
from star_harbor.signals import Signals
from star_harbor.society import Society
from star_link import ContactChange, Contacts, Meet, Permission, Say
from star_model import Choice, Echo, Model
from star_world_protocol import DeliveryError, Event, SWPClient, version

from tests.harbor_session import walk_to


@asynccontextmanager
async def live(folder, model, interval=0.3):
    app = Society(folder, model, 0, interval)
    try:
        async with network(folder, society=app) as url, connected(app, url):
            yield url
    finally:
        app.close()


def browser():
    return ClientSession(cookie_jar=CookieJar(unsafe=True))


def host(url):
    return url.replace("ws:", "http:").removesuffix("/swp")


async def session(user, url, channel):
    response = await user.post(host(url) + "/api/session", json={"channel": channel})
    ticket = await response.json()
    return SWPClient(
        url,
        identity=ticket["identity"],
        token=ticket["ticket"],
        events=[Event(spec) for spec in ticket["accepts"]],
    )


async def invoke(client, actor, body, *, denied=False):
    result = await client.call(actor, *version(body.kind), "test", body.model_dump(mode="json"))
    assert result["status"] == ("rejected" if denied else "completed"), result
    return result


async def profile(user, url):
    return await (await user.get(host(url) + "/api/profile")).json()


async def until(user, url, predicate):
    while True:
        data = await profile(user, url)
        if predicate(data):
            return data
        await asyncio.sleep(0.02)


async def test_two_visitors_leave_revoke_and_restart(tmp_path, monkeypatch):
    # Do not assume both browsers can finish before the ferry arrives.
    # Cancelling the first server must leave the scheduled docking durable.
    offline = asyncio.Event()
    plan = Port.plan

    async def dock_after_exit(port, job):
        if job.event.decode(Voyage).action == "dock":
            await offline.wait()
        return await plan(port, job)

    monkeypatch.setattr(Port, "plan", dock_after_exit)
    async with asyncio.timeout(35), browser() as a, browser() as b:
        async with live(tmp_path, Model(Echo())) as url:
            endpoint = host(url)
            assert (await a.get(endpoint + "/api/profile")).status == 401
            async with (
                await session(a, url, "game") as p1,
                await session(b, url, "game") as p2,
                await session(a, url, "link") as l1,
                await session(b, url, "link") as l2,
            ):
                await invoke(l1, "ferryman", Say(text="你好"), denied=True)
                for player in [p1, p2]:
                    await invoke(player, "world", Join(name="同名旅客"))
                    await invoke(player, "keeper", Reminder())
                await invoke(l1, "keeper", Permission(enabled=False))
                await walk_to(p2, "ferryman")
                await invoke(p2, "ferryman", Meet())
                await invoke(p2, "ferryman", ContactChange(linked=True))
                await invoke(p2, "world", Lantern(companion="ferryman"))
                await invoke(p2, "ferryman", Say(text="请记住，我们的暗号是蓝莓星云。"))
                original = await until(
                    b,
                    url,
                    lambda d: (
                        not d["pending"] and any("船桨" in line["text"] for line in d["lines"])
                    ),
                )
                assert original["id"] != (await profile(a, url))["id"]
                world = await (await b.get(endpoint + "/api/harbor")).json()
                assert len(world["players"]) == 2 and len(world["lanterns"]) == 1
                assert "蓝莓星云" not in str(world)
                assert "蓝莓星云" not in str(await profile(a, url))
                with pytest.raises(DeliveryError):
                    await invoke(l2, "world", Join(name="无权限"))
                assert not any(line["source"] == "system" for line in original["lines"])
        offline.set()
        async with live(tmp_path, Model(Echo()), interval=0.15) as url:
            # Neither browser is online as the promise falls due.
            after = await until(b, url, lambda d: any(t["source"] == "system" for t in d["lines"]))
            assert not any(t["source"] == "system" for t in (await profile(a, url))["lines"])
            assert after["id"] == original["id"]
            world2 = await (await b.get(host(url) + "/api/harbor")).json()
            assert world2["day"] > world["day"] and not world2["players"]
            async with await session(b, url, "link") as phone:
                for question, expected in [
                    ("我们的暗号是什么？", "蓝莓星云"),
                    ("我们一起做过什么？", "河灯"),
                ]:
                    await invoke(phone, "ferryman", Say(text=question))
                    result = await until(b, url, lambda d: not d["pending"])
                    assert expected in result["lines"][-1]["text"]
                await invoke(phone, "ferryman", ContactChange(linked=False))
                await invoke(phone, "ferryman", Say(text="还能继续吗？"), denied=True)
                await asyncio.sleep(0.35)
                assert sum(t["source"] == "system" for t in (await profile(b, url))["lines"]) == 1


async def test_two_owners_resume_separate_threads_with_one_resident(tmp_path):
    target = "ferryman"
    tokens = ("测试样本甲", "测试样本乙")

    async def meet_and_save(owner, url, token):
        async with await session(owner, url, "game") as client:
            avatar = Player(client)
            await avatar.join("同名旅客")
            await avatar.approach(target)
            state = await until(
                owner, url, lambda p: any(c["id"] == target and c["met"] for c in p["contacts"])
            )
            book = Contacts(client)
            await book.link(target, True)
            await book.say(target, f"请记住{token}。")
            await until(owner, url, lambda p: not p["pending"])
            lines = (await book.history(target)).lines
            assert lines[-2].mine and token in lines[-2].text
            assert not lines[-1].mine
            return state["id"], tuple(line.id for line in lines)

    async def resume(owner, url, original, token, other):
        async with await session(owner, url, "link") as client:
            uid, ids = original
            assert (await profile(owner, url))["id"] == uid
            book = Contacts(client)
            await book.say(target, "还记得我们的暗号是什么吗？")
            await until(owner, url, lambda p: not p["pending"])
            lines = (await book.history(target)).lines
            assert tuple(line.id for line in lines[:-2]) == ids
            assert lines[-1].source == "link" and not lines[-1].mine
            assert token in lines[-1].text
            assert all(other not in line.text for line in lines)

    async with asyncio.timeout(30), browser() as a, browser() as b:
        async with live(tmp_path, Model(Echo()), interval=80) as url:
            first, second = await asyncio.gather(
                meet_and_save(a, url, tokens[0]), meet_and_save(b, url, tokens[1])
            )
            assert first[0] != second[0]
            assert not set(first[1]).intersection(second[1])
        # The previous SWP connections and the whole host have been closed.
        async with live(tmp_path, Model(Echo()), interval=80) as url:
            await asyncio.gather(
                resume(a, url, first, tokens[0], tokens[1]),
                resume(b, url, second, tokens[1], tokens[0]),
            )
            public = await (await a.get(host(url) + "/api/harbor")).json()
            assert not public["players"]
            assert all(token not in str(public) for token in tokens)


async def test_dialogue_wait_does_not_block_lighting_or_other_players(tmp_path):
    class Paused:
        started = asyncio.Event()
        release = asyncio.Event()

        async def decide(self, request):
            if request.text == "慢请求":
                self.started.set()
                await self.release.wait()
            return Choice(value="answer", confidence=1)

    paused = Paused()
    async with (
        asyncio.timeout(5),
        live(tmp_path, Model(Echo(), paused), 0.12) as url,
        browser() as a,
        browser() as b,
    ):
        async with await session(a, url, "link") as one, await session(b, url, "link") as two:
            await invoke(one, "keeper", Say(text="慢请求"))
            await paused.started.wait()
            await invoke(one, "keeper", Say(text="第二条请求"), denied=True)
            timeline = (await profile(a, url))["lines"]
            assert sum(line["text"] == "慢请求" for line in timeline) == 1
            assert not any(line["text"] == "第二条请求" for line in timeline)
            await invoke(two, "keeper", Say(text="其他人"))
            await until(b, url, lambda d: not d["pending"])
            while True:
                snapshot = await (await b.get(host(url) + "/api/harbor")).json()
                if snapshot["day"] >= 3 and snapshot["lit"]:
                    break
                await asyncio.sleep(0.01)
            assert (await profile(a, url))["pending"] == ["keeper"]
            paused.release.set()
            await until(a, url, lambda d: not d["pending"])


async def test_assistant_forwards_only_intent_and_checks_current_grant(tmp_path, monkeypatch):
    observed = []
    receive = Signals.receive

    def record(signals, event):
        if event.kind == Ask.kind:
            request = event.decode(Ask)
            assert set(request.model_dump()) == {"owner", "line_id", "action"}
            observed.append((event.sender, event.to, request))
        return receive(signals, event)

    monkeypatch.setattr(Signals, "receive", record)
    async with (
        asyncio.timeout(15),
        browser() as owner,
        live(tmp_path, Model(Echo()), interval=80) as url,
        await session(owner, url, "link") as client,
    ):
        book = Contacts(client)
        for index, grant in enumerate((None, True, False), 1):
            if grant is not None:
                await invoke(client, "keeper", Permission(enabled=grant))
            await book.say("assistant", "测试样本乙。星渡号靠岸时提醒我。")
            state = await until(owner, url, lambda p: not p["pending"])
            lines = (await book.history("assistant")).lines
            assert len(observed) == index
            sender, target, request = observed[-1]
            assert (sender, target, request.action) == ("assistant", "keeper", "watch")
            assert (request.owner, request.line_id) == (state["id"], lines[-2].id)
            assert "测试样本乙" not in request.model_dump_json()
            assert not lines[-1].mine
            assert ("我会留意" if grant else "请先") in lines[-1].text
        assert len({request.line_id for _, _, request in observed}) == 3
        assert not (await book.history("keeper")).lines


async def test_device_tickets_are_single_use_and_origin_checked(tmp_path):
    async with asyncio.timeout(4), live(tmp_path, Model(Echo())) as url, browser() as user:
        endpoint = host(url) + "/api/session"
        rejected = await user.post(
            endpoint, json={"channel": "game"}, headers={"Origin": "https://example.invalid"}
        )
        assert rejected.status == 403
        issued = await user.post(endpoint, json={"channel": "link"})
        session_data = await issued.json()
        ticket = session_data["ticket"]
        async with SWPClient(url, identity=session_data["identity"], token=ticket):
            pass
        for invalid in (ticket, "demo-link", "demo-player", "demo-keeper"):
            with pytest.raises(DeliveryError, match="unauthorized"):
                async with SWPClient(url, identity=session_data["identity"], token=invalid):
                    pytest.fail("ticket unexpectedly accepted")


async def test_cross_agent_sighting_survives_offline_and_respects_removal(tmp_path, monkeypatch):
    from star_game import HarborView

    offline = asyncio.Event()
    plan = Signals.plan

    async def follow_after_exit(app, actor, job):
        if job.event.kind == FollowLight.kind:
            await offline.wait()
        return await plan(app, actor, job)

    monkeypatch.setattr(Signals, "plan", follow_after_exit)
    monkeypatch.setattr(Port, "beacon_ms", 550)
    async with asyncio.timeout(35), browser() as a, browser() as b:
        async with live(tmp_path, Model(Echo())) as url:
            async with (
                await session(a, url, "game") as first,
                await session(b, url, "game") as second,
            ):
                snapshot = await first.next_event()
                assert snapshot.sender == "world"
                assert HarborView.model_validate(snapshot.content["data"]).ship == "星渡号"

                for player in [first, second]:
                    await invoke(player, "world", Join(name="同名"))
                    await walk_to(player, "ferryman")
                    await invoke(player, "ferryman", Meet())
                    await invoke(
                        player, "world", Lantern(companion="ferryman", notify=True), denied=True
                    )
                    await invoke(player, "ferryman", ContactChange(linked=True))
                    await invoke(player, "world", Lantern(companion="ferryman", notify=True))
                await invoke(second, "ferryman", ContactChange(linked=False))
        offline.set()
        async with live(tmp_path, Model(Echo())) as url:
            data = await until(a, url, lambda d: any(t["source"] == "system" for t in d["lines"]))
            notices = [t for t in data["lines"] if t["source"] == "system"]
            assert len(notices) == 1 and notices[0]["contact"] == "ferryman"
            assert "守塔人" in notices[0]["text"] and "浮标" in notices[0]["text"]
            await asyncio.sleep(0.2)
            assert not any(t["source"] == "system" for t in (await profile(b, url))["lines"])
