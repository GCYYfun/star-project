"""Run the deployed SWP stack in a temporary directory, with no external API calls."""

import asyncio
from contextlib import asynccontextmanager
from pathlib import Path
from tempfile import TemporaryDirectory

from aiohttp import ClientSession, CookieJar
from star_game import Player, Reminder, api
from star_link import Contacts, Line
from star_model import Echo, Model
from star_world_protocol import Interaction

from .cast import KEEPER, SHIP
from .device import device
from .network import connected, network
from .society import Society


@asynccontextmanager
async def harbor(folder: Path):
    app = Society(folder, Model(Echo()), 0, 0.7)
    try:
        async with network(folder, society=app) as url, connected(app, url):
            yield url
    finally:
        app.close()


async def wait_for_line(peer: Interaction, source: str, *, after: str | None = None) -> Line:
    contacts = Contacts(peer)
    while True:
        page = await contacts.history(KEEPER)
        fresh = after is None
        for line in page.lines:
            if fresh and line.source == source and not line.mine:
                return line
            if line.id == after:
                fresh = True
        # A racing update is queued even if it arrived during the history call.
        await peer.next_event()


async def scenario(folder: Path) -> list[str]:
    lines = []
    async with ClientSession(cookie_jar=CookieJar(unsafe=True)) as http:
        async with harbor(folder) as url, device(http, url, "game") as peer:
            await Player(peer).join("行舟")
            lines.append(f"玩家  「{SHIP}到了叫我。」")
            await api.REMINDER.invoke(peer, KEEPER, Reminder(), intent="request notification")
            promise = (await Contacts(peer).history(KEEPER)).lines[-1]
            lines.append(f"守塔人「{promise.text}」")

        lines.append("玩家退出游戏。重启世界和角色，Star Link 仍离线。")
        async with harbor(folder) as url:
            base = url.replace("ws:", "http:").removesuffix("/swp")
            while True:
                async with http.get(base + "/api/harbor") as response:
                    state = await response.json()
                if state["players"]:
                    raise RuntimeError("Player remained in the world after disconnect")
                if any(event["kind"] == "arrival" for event in state["events"]):
                    break
                await asyncio.sleep(0.05)
            lines.append("世界  · 守塔人点灯，渡船靠岸。")
            async with device(http, url, "link") as phone:
                notice = await wait_for_line(phone, "system", after=promise.id)
                lines.append(f"Link  · 守塔人「{notice.text}」")
                question = "停在哪个码头？"
                lines.append(f"玩家  「{question}」")
                await Contacts(phone).say(KEEPER, question)
                answer = await wait_for_line(phone, "link", after=notice.id)
                lines.append(f"守塔人「{answer.text}」")
    return lines


async def demo() -> None:
    with TemporaryDirectory() as folder:
        async with asyncio.timeout(12):
            for line in await scenario(Path(folder)):
                print(line)
