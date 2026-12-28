"""AC Profile 1 interoperability on real Harbor, Gateway and Directory listeners."""

import asyncio
import json
import os
import secrets
import sqlite3
from contextlib import closing
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator
from star_gateway.directory import DirectoryError
from star_world_protocol import catalog_schema

from examples.verify_directory import external
from tests.ac_session import (
    CATALOGS,
    MODES,
    MODULES,
    activate,
    add,
    bubble,
    by_actor,
    deployment,
    device,
    enter,
    invitation,
    invoke,
    meet,
    pair,
    ref,
    speak,
)


@pytest.mark.parametrize("mode", MODES)
async def test_contracts_and_negotiation(tmp_path, mode):
    async with deployment(tmp_path) as host:
        grant = await host.register()
        async with await host.connect(grant, mode, speech=False) as agent:
            for target, path in CATALOGS.items():
                spec = json.loads(path.read_text())
                Draft202012Validator(catalog_schema()).validate(spec)
                assert await agent.list_capabilities(target) == spec
            await activate(agent, error="missing_module")
            record = await host.directory.describe(host.token, grant["subject_id"])
            assert record["epoch"] == 0
            result = await invoke(
                agent, "ac.attach", profile="1", modules=MODULES, required=["scene"]
            )
            assert sorted(result["enabled"]) == ["direct", "scene"]
            assert result["missing"] == ["speech"]
            await invoke(agent, "ac.detach", epoch=result["epoch"])
        async with await host.connect(grant, mode) as agent:
            scene = await enter(agent, mode)
            assert scene["self_actor_id"] != grant["subject_id"]
            assert grant["subject_id"] not in json.dumps(scene)
            await invoke(agent, "scene.exit")
            if mode != "ws":
                await agent.leave("world")
            await invoke(agent, "ac.renew", epoch=2)
            await invoke(agent, "ac.detach", epoch=2)


async def test_public_surface_tracks_the_deployment(tmp_path):
    async with deployment(tmp_path) as host, device() as http:
        async with await host.human(http) as client:
            world = {item["name"] for item in (await client.list_capabilities("world"))["tools"]}
            inbox = {item["name"] for item in (await client.list_capabilities("inbox"))["tools"]}
            assert {"scene.approach", "talk.open", "world.join"} <= world
            assert not world & {
                "world.approach",
                "harbor.lantern",
                "harbor.light-lamp",
                "resident.duties",
            }
            assert {"contact.list", "dm.open", "link.overview"} <= inbox
            assert not inbox & {"link.remember", "link.notes", "link.proposals"}
            await invoke(client, "world.join", name="在岸")
            first = (await invoke(client, "scene.read"))["self_actor_id"]
            await invoke(client, "scene.exit")
            await invoke(client, "scene.read", error="not_in_world")
            await invoke(client, "world.walk", stop=True, error="not_in_world")
            await invoke(client, "world.join", name="在岸")
            assert (await invoke(client, "scene.read"))["self_actor_id"] != first


async def test_scene_only_directory_opens_without_expanding_old_grants(tmp_path):
    async with deployment(tmp_path) as host:
        old = await host.register(["scene"])
    # The old v1 layout has the same characters table but no module policy table.
    with closing(sqlite3.connect(tmp_path / "ac/directory.db")) as db:
        db.execute("DROP TABLE character_modules")
    async with deployment(tmp_path) as host:
        subject = old["subject_id"]
        record = await host.directory.describe(host.token, subject)
        assert record["allowed_modules"] == record["modules"] == ["scene"]
        async with await host.connect(old) as agent:
            await activate(agent, error="missing_module")
            current = await activate(agent, ["scene"])
            assert current["subject_id"] == subject and current["epoch"] == 1
            await invoke(agent, "world.join", name=old["name"])
            assert (await invoke(agent, "world.sense"))["self_id"]
        with pytest.raises(DirectoryError, match="scope_forbidden"):
            await host.directory.grant(
                host.token,
                subject,
                generation=1,
                owner_id="crew",
                scopes=["scene"],
                modules=["direct"],
            )


async def test_module_ceiling_and_replacement(tmp_path):
    async with deployment(tmp_path) as host:
        scene = await host.register(["scene"])
        with pytest.raises(DirectoryError, match="scope_forbidden"):
            await host.directory.grant(
                host.token,
                scene["subject_id"],
                owner_id="crew",
                generation=1,
                scopes=["scene"],
                modules=MODULES,
            )
        ticket = await host.directory.ticket(scene["controller_token"], "ws")
        assert set(ticket["services"]) == {"directory", "world"}
        grant = await host.register()
        async with await host.connect(grant) as agent:
            await enter(agent)
            successor = await host.directory.grant(
                host.token,
                grant["subject_id"],
                owner_id="crew",
                generation=1,
                scopes=["scene"],
                modules=["direct"],
            )
            await asyncio.wait_for(agent.wait_closed(), 3)
        with pytest.raises(DirectoryError, match="invalid_controller"):
            await host.directory.ticket(grant["controller_token"], "pb1")
        async with await host.connect(successor, "json1", speech=False) as replacement:
            await activate(replacement, error="missing_module")
            current = await activate(replacement, ["direct"])
            assert current["subject_id"] == grant["subject_id"] and current["epoch"] == 2
            assert current["enabled"] == ["direct"] and not current["scopes"]
            assert not (await invoke(replacement, "contact.list"))["items"]
            await invoke(replacement, "ac.renew", epoch=current["epoch"])
            await invoke(replacement, "ac.detach", epoch=current["epoch"])


@pytest.mark.parametrize("mode", MODES)
async def test_bodies_approach_and_speech(tmp_path, mode):
    async with deployment(tmp_path) as host, device() as http:
        first = await host.register()
        second = await host.register()
        silent = await host.register(["scene"])
        async with (
            await host.human(http) as human,
            await host.connect(first, mode) as actor,
            await host.connect(second) as listener,
            await host.connect(silent, speech=False) as scout,
        ):
            await invoke(human, "world.join", name="云杉")
            one = (await enter(actor, mode))["self_actor_id"]
            two = (await enter(listener))["self_actor_id"]
            await activate(scout, ["scene"])
            await invoke(scout, "world.join", name=silent["name"])
            three = (await invoke(scout, "scene.read"))["self_actor_id"]
            view = await invoke(human, "scene.read")
            assert len(view["actors"]) == 4 and len({one, two, three}) == 3
            assert by_actor(view, one)["name"] == by_actor(view, two)["name"]
            assert "invite" in by_actor(view, one)["actions"]
            assert by_actor(view, three)["actions"] == ["approach"]
            assert first["subject_id"] not in json.dumps(await invoke(human, "world.look"))
            assert first["subject_id"] not in json.dumps(await invoke(listener, "world.sense"))
            greet = await speak(actor, "有谁也喜欢看潮汐？")
            for audience in (human, actor, listener):
                delivery = await bubble(audience)
                assert delivery["refs"] == [greet.content["event_id"]]
                assert delivery["data"]["actor_id"] == one
                assert delivery["data"]["text"] == "有谁也喜欢看潮汐？"
            await invoke(listener, "scene.filter", actor_id=view["self_actor_id"], policy="mute")
            await speak(human, "我也喜欢。")
            assert (await bubble(actor))["data"]["actor_id"] == view["self_actor_id"]
            with pytest.raises(TimeoutError):
                await asyncio.wait_for(listener.next_event(), 0.15)
            trip = await invoke(human, "scene.approach", actor_id=one)
            await asyncio.sleep((trip["route"]["end"] - trip["route"]["start"]) / 1000 + 0.05)
            status = (await invoke(human, "scene.read"))["visit"]
            assert status["ticket"] == trip["ticket"] and status["state"] == "arrived"
            await invoke(actor, "scene.exit")
            after = await invoke(human, "scene.read")
            assert one not in {body["actor_id"] for body in after["actors"]}
            assert after["visit"]["state"] == "missed" and after["visit"]["actor_id"] == one
            await invoke(human, "scene.approach", actor_id=one, error="unknown_actor")
            await invoke(actor, "world.join", name=first["name"])
            assert (await invoke(actor, "scene.read"))["self_actor_id"] != one


async def test_encounter_is_bound_to_both_live_sessions(tmp_path):
    async with deployment(tmp_path) as host, device() as http, device() as other:
        grant = await host.register()
        async with await host.human(http) as human, await host.connect(grant) as actor:
            await invoke(human, "world.join", name="小川")
            await enter(actor)
            await pair(http, other, host)
            async with await host.human(other, "link") as mobile:
                thread, proof = await meet(human, actor, initiator="agent")
                assert not (await invoke(mobile, "contact.list"))["items"]
                await invoke(mobile, "dm.open", encounter_id=proof, error="invalid_encounter")
                await invoke(mobile, "dm.history", **ref(thread), error="access_denied")
                pending = await invoke(actor, "contact.set", **ref(thread), decision="request")
                await invoke(human, "scene.exit")
                await invoke(
                    mobile, "contact.set", **ref(pending), decision="accept", error="access_denied"
                )
                await invoke(
                    human, "contact.set", **ref(pending), decision="accept", error="access_denied"
                )
                await invoke(actor, "dm.history", **ref(pending), error="access_denied")
                await invoke(human, "world.join", name="小川")
                await invoke(human, "dm.open", encounter_id=proof, error="invalid_encounter")
                thread2, _ = await meet(human, actor)
                assert (
                    thread2["thread_id"] == thread["thread_id"]
                    and thread2["revision"] > pending["revision"]
                )
                await invoke(
                    human, "contact.set", **ref(pending), decision="accept", error="stale_revision"
                )
                trip = await invoke(human, "world.walk", target="pine")
                await asyncio.sleep((trip["route"]["end"] - trip["route"]["start"]) / 1000 + 0.15)
                await invoke(actor, "dm.history", **ref(thread2), error="access_denied")


@pytest.mark.parametrize("mode", MODES)
async def test_revoke_fences_private_replay(tmp_path, mode):
    from star_world_protocol import DeliveryError

    async with deployment(tmp_path, residents=True) as host, device() as http, device() as outsider:
        grant = await host.register()
        async with (
            await host.human(http) as human,
            await host.connect(grant, mode) as actor,
            await host.human(outsider, "link") as stranger,
        ):
            await invoke(human, "world.join", name="江枫")
            await enter(actor, mode)
            first, proof = await meet(human, actor)
            thread = await add(human, actor, first)
            text = secrets.token_hex(16)
            msg = await invoke(human, "dm.append", **ref(thread), send_id="ask", text=text)
            prior = await invoke(actor, "dm.history", **ref(thread), action_id="private-read")
            assert prior["items"][0]["text"] == text
            reply = dict(**ref(thread), send_id="ok", text="已收到", reply_to=msg["message_id"])
            await invoke(actor, "dm.append", **reply, action_id="private-write")
            await invoke(stranger, "dm.history", **ref(thread), error="access_denied")
            assert not (await invoke(stranger, "contact.list"))["items"]
            for query in ("world.sense", "scene.read", "link.overview"):
                assert text not in json.dumps(await invoke(human, query))
            await invoke(human, "contact.set", **ref(thread), decision="remove")
            if mode == "ws":
                with pytest.raises(DeliveryError):
                    await invoke(actor, "dm.history", **ref(thread), action_id="private-read")
                with pytest.raises(DeliveryError):
                    await invoke(actor, "dm.append", **reply, action_id="private-write")
            else:
                # QUIC 0.4 carries a delivery refusal as a rejected outcome.
                await invoke(
                    actor,
                    "dm.history",
                    **ref(thread),
                    action_id="private-read",
                    error="access_denied",
                )
                await invoke(
                    actor, "dm.append", **reply, action_id="private-write", error="access_denied"
                )
            await invoke(
                actor,
                "dm.append",
                **ref(thread),
                send_id="late",
                text="过时",
                reply_to=msg["message_id"],
                error="access_denied",
            )
            await invoke(actor, "dm.open", encounter_id=proof, error="spent_encounter")
            assert not (await invoke(actor, "contact.list"))["items"]


async def test_removal_invalidates_an_unused_second_meeting(tmp_path):
    async with deployment(tmp_path) as host, device() as http:
        grant = await host.register()
        async with await host.human(http) as human, await host.connect(grant) as actor:
            await invoke(human, "world.join", name="青芒")
            guest = await enter(actor)
            first, _ = await meet(human, actor)
            thread = await add(human, actor, first)
            active = (await invoke(human, "talk.state"))["items"][0]
            await invoke(human, "talk.leave", **invitation(active))
            request = await invoke(human, "talk.open", mode="pair", actor_id=guest["self_actor_id"])
            second = await invoke(actor, "talk.decide", **invitation(request), accept=True)
            await invoke(human, "contact.set", **ref(thread), decision="remove")
            await invoke(
                actor, "dm.open", encounter_id=second["encounter_id"], error="invalid_encounter"
            )
            assert not (await invoke(actor, "contact.list"))["items"]
            new, _ = await meet(human, actor)
            assert new["thread_id"] == thread["thread_id"] and new["state"] == "temporary"


async def test_block_covers_body_targeting_on_both_game_interfaces(tmp_path):
    async with deployment(tmp_path) as host, device() as http:
        grant = await host.register()
        async with await host.human(http) as human, await host.connect(grant, "pb1") as actor:
            await invoke(human, "world.join", name="竹叶")
            island = await enter(actor, "pb1")
            other = (await invoke(human, "scene.read"))["self_actor_id"]
            temporary, _ = await meet(human, actor)
            link = await add(human, actor, temporary)
            blocked = await invoke(human, "contact.set", **ref(link), decision="block")
            for peer, target in ((human, island["self_actor_id"]), (actor, other)):
                view = await invoke(peer, "scene.read")
                assert by_actor(view, target)["actions"] == []
                await invoke(
                    peer, "talk.open", mode="pair", actor_id=target, error="invitation_forbidden"
                )
                await invoke(peer, "scene.approach", actor_id=target, error="approach_forbidden")
                await invoke(peer, "world.walk", target=target, error="approach_forbidden")
                assert not any(
                    r["state"] == "active" for r in (await invoke(peer, "talk.state"))["items"]
                )
            await speak(actor, "潮声")
            assert (await bubble(actor))["data"]["text"] == "潮声"
            with pytest.raises(TimeoutError):
                await asyncio.wait_for(bubble(human), 0.25)
            await invoke(human, "contact.set", **ref(blocked), decision="unblock")
            assert not (await invoke(actor, "contact.list"))["items"]
            assert (await invoke(actor, "world.walk", target=other))["route"]["points"]


REFERENCE = Path(os.getenv("SWP_REFERENCE_PYTHON", "")).absolute()


@pytest.mark.skipif(not REFERENCE.is_file(), reason="SWP_REFERENCE_PYTHON required")
@pytest.mark.parametrize("mode", ["json1", "pb1"])
async def test_original_sdk_takes_over_direct_without_world(tmp_path, mode):
    async with device() as http:
        async with deployment(tmp_path) as host:
            prior = await host.register()
            async with await host.human(http) as human, await host.connect(prior) as actor:
                await invoke(human, "world.join", name="桥西")
                await enter(actor)
                temporary, _ = await meet(human, actor)
                thread = await add(human, actor, temporary)
                word = "白帆" + secrets.token_hex(6)
                first = await invoke(human, "dm.append", **ref(thread), send_id="island", text=word)
                changes = await invoke(actor, "inbox.sync")
                await invoke(actor, "inbox.ack", cursor=changes["next_cursor"])
                await invoke(human, "scene.exit")
        async with deployment(tmp_path, link_only=True) as portal:
            async with await portal.human(http, "link") as human:
                last = await invoke(
                    human, "dm.append", **ref(thread), send_id="home", text="还记得吗"
                )
                subject = prior["subject_id"]
                grant = await portal.directory.grant(
                    portal.token,
                    subject,
                    generation=1,
                    owner_id="crew",
                    scopes=["scene"],
                    modules=["direct"],
                )
                ticket = await portal.directory.ticket(grant["controller_token"], mode)
                assert set(ticket["services"]) == {"directory", "inbox"}
                receipt = await external(tmp_path / "ac", ticket, reference=REFERENCE)
                assert receipt["subject_id"] == subject and receipt["epoch"] == 2
                assert receipt["thread_id"] == thread["thread_id"]
                history = (await invoke(human, "dm.history", **ref(thread)))["items"]
                assert [m["message_id"] for m in history] == [
                    first["message_id"],
                    last["message_id"],
                    receipt["message_id"],
                ]
                assert history[-1]["reply_to"] == last["message_id"]
                assert history[-1]["text"] == "我还记得" + word
                record = await portal.directory.describe(portal.token, subject)
                assert record["state"] == "offline"


@pytest.mark.parametrize("mode", MODES)
async def test_offline_replacement_without_world(tmp_path, mode):
    async with device() as http, device() as paired:
        async with deployment(tmp_path) as host:
            original = await host.register()
            async with await host.human(http) as human, await host.connect(original, mode) as actor:
                await invoke(human, "world.join", name="远帆")
                await enter(actor, mode)
                thread, _ = await meet(human, actor)
                first = await invoke(
                    human, "dm.append", **ref(thread), send_id="first", text="记住纸船"
                )
                await invoke(
                    actor,
                    "dm.append",
                    **ref(thread),
                    send_id="reply",
                    text="我会记得",
                    reply_to=first["message_id"],
                )
                thread = await add(human, actor, thread)
                changes = await invoke(actor, "inbox.sync")
                await invoke(actor, "inbox.ack", cursor=changes["next_cursor"])
                await pair(http, paired, host)
                await invoke(human, "scene.exit")
            async with await host.human(paired, "link") as mobile:
                incoming = await invoke(
                    mobile, "dm.append", **ref(thread), send_id="off", text="纸船还好吗？"
                )
                assert incoming["position"] == 3

        async with deployment(tmp_path, link_only=True) as host:
            game = await paired.post(host.base + "/api/session", json={"channel": "game"})
            assert game.status == 403
            game.release()
            replacement = await host.directory.grant(
                host.token,
                original["subject_id"],
                generation=1,
                owner_id="crew",
                scopes=["scene"],
                modules=["direct"],
            )
            duplicate = await host.register(["direct"])
            binding = MODES[(MODES.index(mode) + 1) % len(MODES)]
            async with (
                await host.connect(replacement, binding, speech=False) as actor,
                await host.human(paired, "link") as mobile,
                await host.connect(duplicate, speech=False) as stranger,
            ):
                active = await activate(actor, ["direct"])
                assert active["epoch"] == 2 and active["subject_id"] == original["subject_id"]
                await activate(stranger, ["direct"])
                await invoke(stranger, "dm.history", **ref(thread), error="access_denied")
                summary = (await invoke(actor, "contact.list"))["items"][0]
                assert summary["thread_id"] == thread["thread_id"] and summary["state"] == "linked"
                sync = await invoke(actor, "inbox.sync")
                assert [change["position"] for change in sync["changes"]] == [3]
                lines = (await invoke(actor, "dm.history", **ref(thread)))["items"]
                assert lines[0]["message_id"] == first["message_id"]
                assert lines[-1]["message_id"] == incoming["message_id"]
                reply = await invoke(
                    actor,
                    "dm.append",
                    **ref(thread),
                    text="纸船还在港口",
                    send_id="back",
                    reply_to=incoming["message_id"],
                )
                lookup = await invoke(
                    actor, "dm.lookup", thread_id=thread["thread_id"], send_id="back"
                )
                assert lookup["receipt"] == reply
                assert (
                    await invoke(
                        actor,
                        "dm.append",
                        **ref(thread),
                        text="纸船还在港口",
                        send_id="back",
                        reply_to=incoming["message_id"],
                    )
                    == reply
                )
                history = (await invoke(mobile, "dm.history", **ref(thread)))["items"]
                assert [msg["position"] for msg in history] == [1, 2, 3, 4]
                assert (
                    history[-1]["message_id"] == reply["message_id"]
                    and history[-1]["text"] == "纸船还在港口"
                )
                await invoke(actor, "inbox.ack", cursor=sync["next_cursor"])
