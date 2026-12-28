"""Run a third-party process from a fresh directory with only the installed SWP wheel."""

import asyncio
import json
import math
import secrets
import shutil
import signal
from contextlib import asynccontextmanager

import pytest

from examples.ac.install import build_wheel, install_wheel
from examples.package_sdk import release
from tests.ac_session import MODES, bubble, deployment, device, invitation, invoke, pair, ref, speak
from tests.interop.release import unpack


@pytest.fixture(scope="module")
def guest(tmp_path_factory):
    build = tmp_path_factory.mktemp("ac-kit")
    wheel = build_wheel(build)
    package = release(build, ac_only=True)
    folder = tmp_path_factory.mktemp("sdk-only").resolve()
    unpack(package, folder)
    assert {
        file.relative_to(folder).as_posix() for file in folder.rglob("*") if file.is_file()
    } == {
        "agent.py",
        "README.md",
        "profile-1.md",
        f"python/{wheel.name}",
        "contracts/ac/1/directory.json",
        "contracts/ac/1/harbor.json",
        "contracts/ac/1/inbox.json",
    }
    return folder, install_wheel(folder, folder / "python" / wheel.name)


@asynccontextmanager
async def independent(guest, host, grant, binding, *flags):
    folder, python = guest
    admission = await host.directory.ticket(grant["controller_token"], binding)
    shutil.copyfile(host.cert, folder / "public.crt")
    proc = await asyncio.create_subprocess_exec(
        python,
        "-I",
        "agent.py",
        "--ca",
        "public.crt",
        *flags,
        cwd=folder,
        env={"HOME": str(folder), "LANG": "en_US.UTF-8"},
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    try:
        proc.stdin.write(json.dumps(admission).encode() + b"\n")
        await proc.stdin.drain()
        proc.stdin.close()
        info = await asyncio.wait_for(proc.stdout.readline(), 12)
        if not info:
            raise AssertionError("Isolated AC failed to start")
        assert json.loads(info)["state"] == "ready"
        yield proc
        assert proc.returncode is None
    finally:
        if proc.returncode is None:
            proc.send_signal(signal.SIGINT)
            try:
                await asyncio.wait_for(proc.wait(), 5)
            except TimeoutError:
                proc.kill()
                await proc.wait()
        assert not await proc.stdout.read()
        assert not await proc.stderr.read()


async def wait_for(check):
    async with asyncio.timeout(10):
        while True:
            if result := await check():
                return result
            await asyncio.sleep(0.1)


async def linked(peer):
    entries = (await invoke(peer, "contact.list"))["items"]
    return next((c for c in entries if c["state"] == "linked"), None)


async def answer(peer, thread, message):
    async def find():
        items = (await invoke(peer, "dm.history", **ref(thread)))["items"]
        return next((m for m in items if m["reply_to"] == message["message_id"]), None)

    return await wait_for(find)


async def test_host_respects_a_quiet_agents_refusal(guest, tmp_path):
    async with device() as http, deployment(tmp_path) as host:
        grant = await host.register()
        async with await host.human(http) as human:
            await invoke(human, "world.join", name="远帆")
            async with independent(guest, host, grant, "json1", "--quiet", "--decline"):
                others = (await invoke(human, "scene.read"))["actors"]
                actor = next(a for a in others if a["role"] == "agent")
                request = await invoke(human, "talk.open", mode="pair", actor_id=actor["actor_id"])

                async def decision():
                    items = (await invoke(human, "talk.state"))["items"]
                    return next(
                        (
                            r
                            for r in items
                            if r["conversation_id"] == request["conversation_id"]
                            and r["state"] != "pending"
                        ),
                        None,
                    )

                response = await wait_for(decision)
                assert response["state"] == "declined" and not response["encounter_id"]
                assert not (await invoke(human, "contact.list"))["items"]
                with pytest.raises(TimeoutError):
                    await asyncio.wait_for(bubble(human), 0.3)


async def test_sdk_only_agent_can_lead_a_walk(guest, tmp_path):
    async with device() as http, deployment(tmp_path) as host:
        grant = await host.register()
        async with independent(guest, host, grant, "ws"), await host.human(http) as human:
            await invoke(human, "world.join", name="小雪")
            actor = (await bubble(human))["data"]["actor_id"]
            original = await invoke(human, "world.sense")
            tower = next(s for s in original["scene"]["sites"] if "灯塔" in s["name"])
            await speak(human, "一起去灯塔吧")
            heard = [(await bubble(human))["data"] for _ in range(2)]
            reply = next(m for m in heard if m["actor_id"] == actor)
            assert tower["name"] in reply["text"] and "等你" in reply["text"]
            scene = await invoke(human, "scene.read")
            traveler = next(a for a in scene["actors"] if a["actor_id"] == actor)
            route = traveler["route"]
            assert route["end"] > route["start"]
            end, center = route["points"][-1], tower["point"]
            assert (
                math.hypot(end["x"] - center["x"], end["z"] - center["z"]) <= tower["radius"] + 1.9
            )
            await asyncio.sleep(max(0, route["end"] - scene["version"]) / 1000 + 0.1)
            after = await invoke(human, "scene.read")
            person = next(a for a in after["actors"] if a["actor_id"] == actor)
            assert "nearby" not in person["actions"] and "invite" not in person["actions"]
            before = next(a for a in original["scene"]["actors"] if a["id"] == original["self_id"])
            me = next(a for a in after["actors"] if a["actor_id"] == after["self_actor_id"])
            assert me["route"] == before["route"]
            trip = await invoke(human, "scene.approach", actor_id=actor)
            delay = trip["route"]["end"] - trip["route"]["start"]
            await asyncio.sleep(delay / 1000 + 0.1)
            again = await invoke(human, "scene.read")
            assert again["visit"]["state"] == "arrived"
            assert "invite" in next(a for a in again["actors"] if a["actor_id"] == actor)["actions"]


@pytest.mark.parametrize("binding", MODES)
async def test_sdk_only_agent(guest, tmp_path, binding):
    secret = "贝壳" + secrets.token_hex(4)
    name = "海风" + secrets.token_hex(3)
    async with device() as http, device() as mobile:
        async with deployment(tmp_path) as host:
            grant = await host.register(name=name)
            async with independent(guest, host, grant, binding), await host.human(http) as human:
                await invoke(human, "world.join", name="拾光")
                greeting = (await bubble(human))["data"]
                assert name in greeting["text"] and "拾光" in greeting["text"]
                self_id = (await invoke(human, "scene.read"))["self_actor_id"]
                await speak(human, "带我去灯塔")
                heard = [(await bubble(human))["data"] for _ in range(2)]
                assert {x["actor_id"] for x in heard} == {self_id, greeting["actor_id"]}
                assert "西北" in next(x for x in heard if x["actor_id"] != self_id)["text"]
                offer = await invoke(human, "talk.open", mode="pair", actor_id=greeting["actor_id"])

                async def accepted():
                    talks = (await invoke(human, "talk.state"))["items"]
                    return next(
                        (
                            item
                            for item in talks
                            if item["conversation_id"] == offer["conversation_id"]
                            and item["state"] == "active"
                        ),
                        None,
                    )

                proof = await wait_for(accepted)
                temporary = await invoke(human, "dm.open", encounter_id=proof["encounter_id"])
                for index, text in enumerate(("暗号是" + secret, "还记得暗号吗？")):
                    saved = await invoke(
                        human, "dm.append", **ref(temporary), text=text, send_id=str(index)
                    )
                    reply = await answer(human, temporary, saved)
                    assert secret in reply["text"] and reply["position"] == 2 * index + 2
                await invoke(human, "contact.set", **ref(temporary), decision="request")
                thread = await wait_for(lambda: linked(human))
                assert thread["thread_id"] == temporary["thread_id"]
                await pair(http, mobile, host)
                await invoke(human, "talk.leave", **invitation(proof))
                await invoke(human, "scene.exit")
            async with await host.human(mobile, "link") as paired:
                offline = await invoke(
                    paired, "dm.append", **ref(thread), text="还记得我们的暗号吗？", send_id="5"
                )
                assert offline["position"] == 5

        async with deployment(tmp_path, link_only=True) as portal:
            async with (
                independent(guest, portal, grant, binding, "--direct-only"),
                await portal.human(mobile, "link") as paired,
            ):
                reply = await answer(paired, thread, offline)
                assert reply["position"] == 6 and secret in reply["text"]
                assert (await linked(paired))["thread_id"] == thread["thread_id"]
