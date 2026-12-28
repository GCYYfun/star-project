"""Opt-in, isolated paid smoke test. Only synthetic island actions and messages enter the model."""

import argparse
import asyncio
import json
from contextlib import suppress
from dataclasses import replace
from pathlib import Path
from tempfile import TemporaryDirectory

from aiohttp import ClientSession, CookieJar
from star_harbor.network import network
from star_harbor.service import select_model
from star_harbor.society import Society
from star_world_protocol import SWPClient


async def call(peer, actor, tool, **params):
    result = await peer.call(actor, tool, "1", "verify", params)
    if result["status"] != "completed":
        raise RuntimeError(f"{tool}: {result['status']}")
    return result["data"]


async def enter(http, url, channel):
    host = url.replace("ws:", "http:").removesuffix("/swp")
    async with http.post(host + "/api/session", json={"channel": channel}) as response:
        data = await response.json()
    return SWPClient(url, identity=data["identity"], token=data["ticket"])


async def ask(peer, text, actor="ferryman"):
    await call(peer, actor, "link.say", text=text)
    while True:
        profile = await call(peer, "inbox", "link.profile")
        if not profile["pending"]:
            return next(
                line["text"]
                for line in reversed(profile["lines"])
                if line["contact"] == actor and not line["mine"]
            )
        await asyncio.sleep(0.3)


async def survey(society, link):
    answer = await ask(
        link,
        "请替我联系守塔人，查一下北湾栈桥的实际施工状态和所需的两种材料，简要回复。",
        "assistant",
    )
    records = society.peers.executors["keeper"].records
    confirmed = any(
        sender == "assistant"
        and json.loads(r.body)["name"] == "resident.survey"
        and r.history
        and r.history[-1]["status"] == "completed"
        for (_, sender, _), r in records.items()
    )
    if not confirmed or "木" not in answer or "石" not in answer:
        raise RuntimeError(f"Survey failed (SWP receipt confirmed={confirmed})")
    if society.port.island.project("bridge").planned:
        raise RuntimeError("Read-only query changed the world")
    print("assistant → keeper → world · confirmed both supplies, no construction", flush=True)


async def visit(society, url):
    # Both initial decisions take place before the first human is issued a ticket.
    while True:
        choices = {
            key: next((t for t in mind.recent() if len(t.alternatives) > 1), None)
            for key, mind in society.inhabitants.minds.items()
        }
        if all(choices.values()):
            break
        await asyncio.sleep(0.2)
    for key, t in choices.items():
        print("AC", key, t.source, t.key, t.status, "confidence", t.confidence, flush=True)
        if t.source not in ("model", "uncertain") or t.status != "completed":
            raise RuntimeError("No confirmed autonomous model response")
    async with ClientSession(cookie_jar=CookieJar(unsafe=True)) as http:
        async with await enter(http, url, "game") as player:
            await call(player, "world", "world.join", name="测试旅人")
            motion = await call(player, "world", "world.walk", target="ferryman")
            path = motion["route"]
            await asyncio.sleep((path["end"] - path["start"]) / 1000 + 0.2)
            await call(player, "ferryman", "link.meet")
            await call(player, "ferryman", "link.contact", linked=True)
            await ask(player, "请记住，我们在潮生岛约好的暗号是蓝杉月。简短确认即可。")
        async with await enter(http, url, "link") as link:
            answer = await ask(link, "还记得在游戏里约好的暗号吗？只说暗号。")
            if "蓝杉月" not in answer:
                raise RuntimeError("Cross-channel recall failed")
            print("game → Star Link · recalled synthetic passphrase", flush=True)
            await survey(society, link)


async def check(folder, source):
    reports = []

    def observe(report):
        reports.append(report)
        print(
            report.provider,
            report.domain,
            report.status,
            round(report.elapsed, 2),
            report.usage.total_tokens if report.usage else None,
            flush=True,
        )

    async with asyncio.timeout(120), ClientSession() as http:
        model, _ = select_model(http, openai_env=source)
        society = Society(folder, replace(model, observe=observe), 0, 60)
        try:
            async with network(folder, society=society) as url:
                worker = asyncio.create_task(society.run(url))
                try:
                    await visit(society, url)
                finally:
                    worker.cancel()
                    with suppress(asyncio.CancelledError):
                        await worker
        finally:
            society.close()
        if sum(r.domain == "language" and r.status == "completed" for r in reports) < 4:
            raise RuntimeError("Four real Responses API completions required")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--openai-env", type=Path, required=True)
    with TemporaryDirectory() as folder:
        asyncio.run(check(Path(folder), parser.parse_args().openai_env))
