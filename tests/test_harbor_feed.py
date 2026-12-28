import asyncio
from contextlib import suppress

from aiohttp import ClientSession
from star_game import Arrival, Dusk, LightLamp
from star_world_protocol.mailbox import connect

from examples.mailbox.characters import KEEPER, PIER, SHIP, WORLD
from examples.mailbox.network import network, token
from examples.mailbox.world import LiveHarbor


async def test_game_and_link_are_served_without_shadowing_each_other(tmp_path):
    game, link = tmp_path / "game", tmp_path / "link"
    for root in [game, link]:
        (root / "_app").mkdir(parents=True)
        (root / "index.html").write_text(root.name)
        (root / "_app" / "app.js").write_text(root.name)

    async with (
        network(tmp_path, website=link, game_website=game, harbor=LiveHarbor(20)) as url,
        ClientSession(base_url=url.replace("ws:", "http:").removesuffix("/swp")) as http,
    ):
        async with http.get("/game", allow_redirects=False) as response:
            assert response.status == 302 and response.headers["Location"] == "/game/"
        for path, expected in [
            ("/", "link"),
            ("/_app/app.js", "link"),
            ("/game/", "game"),
            ("/game/_app/app.js", "game"),
        ]:
            async with http.get(path) as response:
                assert response.status == 200 and await response.text() == expected

        async with http.get("/api/harbor") as response:
            assert response.headers["Cache-Control"] == "no-store"
            state = await response.json()
            assert state.pop("now") > 1_000_000_000_000
            assert state == {
                "day": 0,
                "lit": False,
                "ship": SHIP,
                "pier": PIER,
                "interval": 20,
                "nextArrival": None,
                "events": [],
            }
        async with http.post("/api/harbor") as response:
            assert response.status == 405


async def test_only_accepted_light_actions_start_real_arrivals(tmp_path):
    harbor = LiveHarbor(interval=0.15)
    async with (
        asyncio.timeout(5),
        network(tmp_path, harbor=harbor) as url,
        ClientSession(base_url=url.replace("ws:", "http:").removesuffix("/swp")) as http,
        connect(url, token(WORLD)) as world,
        connect(url, token(KEEPER)) as keeper,
    ):
        task = asyncio.create_task(harbor.run(world))
        try:
            dusk = await keeper.receive()
            assert dusk.decode(Dusk).day == 1
            await keeper.ack(dusk)
            await keeper.emit(WORLD, LightLamp(day=2))
            await asyncio.sleep(harbor.interval)
            async with http.get("/api/harbor") as response:
                waiting = await response.json()
                assert waiting["day"] == 1 and not waiting["lit"]
                assert waiting["nextArrival"] is None
                assert [e["kind"] for e in waiting["events"]] == ["dusk"]

            await keeper.emit(WORLD, LightLamp(day=1))
            while True:
                async with http.get("/api/harbor") as response:
                    lit = await response.json()
                    if lit["nextArrival"] is not None:
                        break
            assert lit["lit"] and lit["nextArrival"] >= lit["events"][-1]["at"] + 150
            arrived = await keeper.receive()
            assert arrived.decode(Arrival) == Arrival(day=1, ship=SHIP, pier=PIER)
            await keeper.ack(arrived)
            async with http.get("/api/harbor") as response:
                events = (await response.json())["events"][:3]
                assert [e["kind"] for e in events] == ["dusk", "lit", "arrival"]
                assert [e["id"] for e in events] == [1, 2, 3]
                assert all(e["day"] == 1 for e in events)
                assert all(set(e) == {"id", "kind", "day", "at"} for e in events)
        finally:
            task.cancel()
            with suppress(asyncio.CancelledError):
                await task
