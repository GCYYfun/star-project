"""Real endpoints and protocol helpers shared by profile and isolated process tests."""

import asyncio
import json
import secrets
from contextlib import asynccontextmanager
from pathlib import Path

from aiohttp import ClientSession, CookieJar
from star_gateway.directory import DirectoryClient
from star_harbor.network import connected, network
from star_harbor.profile import ProfileOptions
from star_harbor.society import Society
from star_model import Echo, Model
from star_world_protocol import Event, SWPClient, quic

APPS = Path(__file__).parents[1] / "apps"
CATALOGS = {
    "directory": APPS / "star-gateway/contracts/ac/1/directory.json",
    "world": APPS / "star-game/contracts/ac/1/harbor.json",
    "inbox": APPS / "star-link/contracts/ac/1/inbox.json",
}
MODULES = ["scene", "speech", "direct"]
MODES = ["ws", "json1", "pb1"]


class Harbor:
    def __init__(self, folder, url, http, control, token):
        self.url = url
        self.base = url.replace("ws:", "http:").removesuffix("/swp")
        self.cert = folder / "ac/tls/localhost.crt"
        self.directory = DirectoryClient(http, control)
        self.token = token

    async def register(self, modules=MODULES, name="听潮"):
        params = dict(scopes=["scene", "walk", "use"], owner_id="crew", modules=modules)
        record = await self.directory.register(self.token, name=name, **params)
        return await self.directory.grant(
            self.token, record["subject_id"], generation=record["generation"], **params
        )

    async def connect(self, grant, mode="ws", *, speech=True):
        ticket = await self.directory.ticket(grant["controller_token"], mode)
        endpoint = ticket["endpoint"]
        events = []
        if speech:
            for spec in json.loads(CATALOGS["world"].read_text())["events"]:
                if spec["name"] in ("talk.heard", "talk.say"):
                    direction = "accepts" if spec["direction"] == "emits" else "emits"
                    events.append(Event({**spec, "direction": direction}))
        credentials = dict(identity=ticket["peer_id"], token=ticket["token"], events=events)
        if mode == "ws":
            return SWPClient(f"ws://127.0.0.1:{endpoint['port']}/swp", **credentials)
        target = quic.Target("127.0.0.1", endpoint["port"], self.cert)
        return quic.Client(target, encoding=mode, **credentials)

    async def human(self, http, channel="game"):
        async with http.post(
            self.base + "/api/session", json={"channel": channel, "scene": True}
        ) as response:
            data = await response.json()
        return SWPClient(
            self.url,
            identity=data["identity"],
            token=data["ticket"],
            events=[Event(item) for item in data["accepts"] + data.get("emits", [])],
        )


@asynccontextmanager
async def deployment(folder, *, link_only=False, residents=False):
    token = secrets.token_urlsafe()
    config = ProfileOptions(token, port=0, residents=residents, link_only=link_only)
    society = Society(folder, Model(Echo()), 0, 12, ac=config)
    try:
        async with (
            asyncio.timeout(45),
            ClientSession() as http,
            network(folder, society=society) as url,
            connected(society, url),
        ):
            yield Harbor(folder, url, http, society.ac.control_port, token)
    finally:
        society.close()


async def invoke(peer, op, *, error=None, action_id=None, **params):
    target = {
        "ac": "directory",
        "world": "world",
        "scene": "world",
        "talk": "world",
    }.get(op.split(".")[0], "inbox")
    result = await peer.call(target, op, "1", op, params, action_id=action_id)
    if error:
        assert result["status"] == "rejected" and result["data"]["text"] == error
    else:
        assert result["status"] == "completed", result["status"]
    return result["data"]


async def activate(peer, modules=MODULES, **kwargs):
    return await invoke(peer, "ac.attach", profile="1", modules=modules, required=modules, **kwargs)


async def enter(peer, mode="ws"):
    active = await activate(peer)
    if mode != "ws":
        await peer.join("world")
    await invoke(peer, "world.join", name=active["name"])
    return await invoke(peer, "scene.read")


async def bubble(peer):
    async with asyncio.timeout(4):
        while True:
            event = await peer.next_event()
            if event.content["name"] == "talk.heard":
                assert event.sender == "world"
                return event.content


async def speak(peer, text):
    room = await invoke(peer, "talk.open", mode="nearby")
    return await peer.emit_event(
        "world",
        "talk.say",
        "1",
        {"conversation_id": room["conversation_id"], "revision": room["revision"], "text": text},
    )


def by_actor(scene, key):
    return next(a for a in scene["actors"] if a["actor_id"] == key)


def ref(thread):
    return {"thread_id": thread["thread_id"], "revision": thread["revision"]}


def invitation(room):
    return {"conversation_id": room["conversation_id"], "revision": room["revision"]}


async def meet(human, agent, *, initiator="human"):
    first, second = (human, agent) if initiator == "human" else (agent, human)
    target = (await invoke(second, "scene.read"))["self_actor_id"]
    offer = await invoke(first, "talk.open", mode="pair", actor_id=target)
    pending = (await invoke(second, "talk.state"))["items"]
    assert pending[0]["incoming"] and pending[0]["encounter_id"] is None
    assert offer["state"] == "pending" and offer["conversation_id"] == pending[0]["conversation_id"]
    response = await invoke(second, "talk.decide", **invitation(offer), accept=True)
    key = response["encounter_id"]
    assert key and response["state"] == "active"
    opened = await invoke(human, "dm.open", encounter_id=key)
    assert opened == await invoke(agent, "dm.open", encounter_id=key)
    return opened, key


async def add(human, agent, thread):
    pending = await invoke(human, "contact.set", **ref(thread), decision="request")
    result = await invoke(agent, "contact.set", **ref(pending), decision="accept")
    assert result["thread_id"] == thread["thread_id"] and result["state"] == "linked"
    return result


async def pair(http, other, host):
    async with http.post(host.base + "/api/code", json={}) as request:
        ticket = await request.json()
    async with other.post(host.base + "/api/pair", json=ticket) as result:
        assert result.ok


def device():
    return ClientSession(cookie_jar=CookieJar(unsafe=True))
