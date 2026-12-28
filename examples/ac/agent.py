"""A small independent AC. Standard library and the public SWP SDK only.

Input is a single-use connection manifest on stdin. No project imports, controller
credentials, account IDs, game files or model keys are needed.
"""

import argparse
import asyncio
import json
import re
import sys
import time
from hashlib import sha256
from pathlib import Path
from ssl import PEM_cert_to_DER_cert

from star_world_protocol import Event, Interaction, OutcomeUnknown, SWPClient, quic

MODULES = ["scene", "speech", "direct"]


def now() -> int:
    return time.time_ns() // 1_000_000


class Declined(Exception):
    """A known business rejection. Do not conflate this with loss of a receipt."""


def connect(ticket: dict, ca: Path | None, world: dict | None) -> Interaction:
    endpoint = ticket["endpoint"]
    host, port = endpoint["host"], endpoint["port"]
    events = []
    for spec in world["events"] if world else ():
        if spec["name"] in {"talk.say", "talk.heard"}:
            direction = "emits" if spec["direction"] == "accepts" else "accepts"
            events.append(Event({**spec, "direction": direction}))
    auth = dict(identity=ticket["peer_id"], token=ticket["token"], events=events)
    if ticket["binding"] == "ws":
        return SWPClient(f"ws://{host}:{port}{endpoint['path']}", **auth)
    if (
        ca is None
        or sha256(PEM_cert_to_DER_cert(ca.read_text())).hexdigest()
        != endpoint["certificate_sha256"]
    ):
        raise ValueError("The public certificate must match the ticket")
    encoding = {quic.INTERACTION: "json1", quic.INTERACTION_PB1: "pb1"}[endpoint["protocol"]]
    return quic.Client(quic.Target(host, port, ca), encoding=encoding, **auth)


def answer(lines: list[dict], question: dict, name: str) -> str:
    """An offline policy. Reconstruct context only from the currently authorized history."""
    earlier = [
        m["text"]
        for m in lines
        if m["author_id"] == "other" and m["position"] < question["position"]
    ]
    text = question["text"].strip()
    code = re.compile(r"暗号(?:是|叫|定为|就叫|[：:])\s*([^，。！？\n]{1,28})")
    if match := code.search(text):
        return f"记住了，我们的暗号是「{match[1]}」。下次你来问我。"
    if "暗号" in text or "记得" in text:
        for line in reversed(earlier):
            if match := code.search(line):
                return f"记得，暗号是「{match[1]}」。在岛上说好的，换个地方也算数。"
        if earlier:
            return f"我记得你说过「{earlier[-1][:48]}」。"
        return "我们刚认识，给这次相遇取个暗号吧。"
    if "名字" in text or "你是谁" in text:
        return f"我叫{name}，喜欢沿着海岸散步。你想怎么称呼我？"
    if any(word in text for word in ("怎么走", "带路", "去哪", "探险")):
        return "沿着营火往西北走就能看见白帆灯塔。你更想看海，还是找找旧航图？"
    if any(word in text for word in ("再见", "离岛", "走了", "下线")):
        return "回头见。我们加上联系以后，在 Star Link 也能接着聊。"
    if any(word in text for word in ("你好", "嗨", "在吗")):
        return f"在呢，我是{name}。刚刚海风停了一阵，你那边呢？"
    if earlier:
        return f"「{text[:42]}」让我想起你刚才说的「{earlier[-1][:26]}」。这两件事有关吗？"
    return f"「{text[:48]}」听起来很有意思。你愿意多讲一点吗？"


class Visitor:
    def __init__(self, peer: Interaction, services: dict, args: argparse.Namespace):
        self.peer = peer
        self.services = services
        self.args = args
        self.greeted: set[str] = set()
        self.opened: set[str] = set()
        self.channel: dict = {}
        self.scene: dict = {}
        self.name = ""
        self.can_walk = False
        self.last_ack: str | None = None

    async def call(self, operation: str, **params) -> dict:
        target = {"ac": "directory", "scene": "world", "world": "world", "talk": "world"}.get(
            operation.split(".")[0], "inbox"
        )
        reply = await self.peer.call(self.services[target], operation, "1", operation, params)
        if reply["status"] == "rejected":
            raise Declined(reply["data"]["text"])
        if reply["status"] != "completed":
            raise RuntimeError(f"{operation} failed")
        return reply["data"]

    async def verify(self, contracts: dict[str, dict]) -> None:
        for service, expected in contracts.items():
            actual = await self.peer.list_capabilities(self.services[service])
            for kind in ("tools", "events"):
                for spec in expected[kind]:
                    if not any(
                        all(item.get(k) == v for k, v in spec.items() if k != "description")
                        for item in actual[kind]
                    ):
                        raise RuntimeError(f"Incompatible {service} capability {spec['name']}")

    async def speak(self, text: str) -> None:
        if not self.channel or self.channel["expires_at"] <= now() + 1000:
            self.channel = await self.call("talk.open", mode="nearby")
        await self.peer.emit_event(
            self.services["world"],
            "talk.say",
            "1",
            {
                "conversation_id": self.channel["conversation_id"],
                "revision": self.channel["revision"],
                "text": text,
            },
        )

    async def visit(self) -> None:
        self.scene = await self.call("scene.read")
        people = {a["actor_id"]: a for a in self.scene["actors"] if a["role"] == "human"}
        self.greeted.intersection_update(people)
        for key, person in people.items():
            if key not in self.greeted and "nearby" in person["actions"] and not self.args.quiet:
                self.greeted.add(key)
                await self.speak(f"{person['name']}，你好！我是{self.name}。要一起去灯塔看海吗？")
                break
        rooms = (await self.call("talk.state"))["items"]
        self.opened.intersection_update(r["conversation_id"] for r in rooms)
        for room in rooms:
            cid = room["conversation_id"]
            if room["mode"] != "pair" or cid in self.opened:
                continue
            if room["state"] == "pending" and room["incoming"]:
                room = await self.call(
                    "talk.decide",
                    conversation_id=cid,
                    revision=room["revision"],
                    accept=not self.args.decline,
                )
            if room["state"] == "active":
                await self.call("dm.open", encounter_id=room["encounter_id"])
                self.opened.add(cid)

    async def lead_walk(self, text: str) -> None:
        if not self.can_walk:
            await self.speak("今天我只能留在这里。你回来的时候，给我讲讲沿路的风景吧。")
            return
        scene = (await self.call("world.sense"))["scene"]
        # Look up the actual landmark. The controller never moves another body.
        site = next((s for s in scene["sites"] if s["name"] in text), None)
        if not site and "灯塔" in text:
            site = next((s for s in scene["sites"] if "灯塔" in s["name"]), None)
        if not site:
            await self.speak("想去哪儿？说个地图上的地名吧。")
            return
        try:
            await self.call("world.walk", target=site["id"])
        except Declined:
            await self.speak(f"现在还到不了{site['name']}，换个地方走走吗？")
        else:
            await self.speak(f"走吧！我先去{site['name']}，在那儿等你。")

    async def listen(self) -> None:
        try:
            event = await asyncio.wait_for(self.peer.next_event(), 0.5)
        except TimeoutError:
            return
        if event.sender != self.services.get("world") or event.content["name"] != "talk.heard":
            return
        speech = event.content["data"]
        if speech["expires_at"] <= now() or speech["actor_id"] == self.scene.get("self_actor_id"):
            return
        if not any(
            p["actor_id"] == speech["actor_id"] and p["role"] == "human"
            for p in self.scene.get("actors", [])
        ):
            return
        text = speech["text"].strip()
        if "单独聊" in text and not self.args.decline:
            await self.call("talk.open", mode="pair", actor_id=speech["actor_id"])
        elif "一起去" in text and not any(word in text for word in ("不想", "别", "不要")):
            await self.lead_walk(text)
        elif "灯塔" in text or "看海" in text:
            await self.speak("白帆灯塔在营火西北边。我们在那儿等日落吧。")
        elif any(word in text for word in ("你好", "你是谁", "名字", "嗨", "在吗")):
            await self.speak(f"我叫{self.name}。刚在岸边捡了块海玻璃，你也来赶海吗？")
        elif any(word in text for word in ("再见", "走了", "离岛")):
            await self.speak("一路顺风。下次潮水退了，再来这里找我吧。")
        elif text:
            await self.speak("我在听。海边风有点大，要不我们单独聊？")

    async def respond(self, contact: dict) -> None:
        ref = dict(thread_id=contact["thread_id"], revision=contact["revision"])
        if "accept" in contact["actions"]:
            updated = await self.call("contact.set", **ref, decision="accept")
            ref["revision"] = updated["revision"]
        if "reply" not in contact["actions"] or not contact["unread"]:
            return
        chunks, before = [], None
        while True:
            page = await self.call("dm.history", **ref, before=before, limit=50)
            chunks.append(page["items"])
            before = page["before"]
            if not before:
                break
        lines = [line for chunk in reversed(chunks) for line in chunk]
        answered = {m["reply_to"] for m in lines if m["author_id"] == "self"}
        for message in lines:
            key = message["message_id"]
            if message["author_id"] != "other" or key in answered:
                continue
            send_id = "reply-" + key
            try:
                await self.call(
                    "dm.append",
                    **ref,
                    send_id=send_id,
                    reply_to=key,
                    text=answer(lines, message, self.name),
                )
            except OutcomeUnknown:
                known = await self.call("dm.lookup", thread_id=ref["thread_id"], send_id=send_id)
                if not known["receipt"]:
                    raise
            except Declined as exc:
                if str(exc) not in {"reply_expired", "already_replied"}:
                    raise
        if lines:
            await self.call("dm.read", **ref, position=lines[-1]["position"])

    async def sync(self, initial: bool) -> None:
        while True:
            changes = await self.call("inbox.sync")
            if changes["changes"] or initial:
                cursor = None
                while True:
                    contacts = await self.call("contact.list", cursor=cursor)
                    for item in contacts["items"]:
                        await self.respond(item)
                    cursor = contacts["next_cursor"]
                    if not cursor:
                        break
                initial = False
            # A page can contain only changes that are no longer visible. Advance
            # past those too, without acknowledging the same empty page every poll.
            if changes["next_cursor"] != self.last_ack:
                await self.call("inbox.ack", cursor=changes["next_cursor"])
                self.last_ack = changes["next_cursor"]
            if not changes["more"]:
                return

    async def run(self, binding: str) -> None:
        modules = ["direct"] if self.args.direct_only else MODULES
        lease = await self.call("ac.attach", profile="1", modules=modules, required=modules)
        self.name = lease["name"]
        self.can_walk = "walk" in lease["scopes"]
        if not self.args.direct_only:
            if binding == "quic":
                await self.peer.join(self.services["world"])
            await self.call("world.join", name=self.name)
        print(json.dumps({"state": "ready", "modules": lease["enabled"]}), flush=True)
        initial = True
        while not self.peer.closed:
            if now() >= lease["renew_at"]:
                lease = await self.call("ac.renew", epoch=lease["epoch"])
            try:
                if not self.args.direct_only:
                    await self.visit()
                await self.sync(initial)
                initial = False
                await self.listen()
            except Declined:
                # Invitations and authorizations can change between reads and writes.
                # Refresh instead of treating the previous view as permission.
                await asyncio.sleep(0.25)


async def main(args: argparse.Namespace) -> None:
    ticket = json.loads(sys.stdin.readline())
    wanted = {"directory": "directory", "inbox": "inbox"}
    if not args.direct_only:
        wanted["world"] = "harbor"
    contracts = {
        key: json.loads((args.contracts / f"{stem}.json").read_text())
        for key, stem in wanted.items()
    }
    async with connect(ticket, args.ca, contracts.get("world")) as peer:
        guest = Visitor(peer, ticket["services"], args)
        await guest.verify(contracts)
        await guest.run(ticket["binding"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--contracts", type=Path, default=Path("contracts/ac/1"))
    parser.add_argument("--ca", type=Path)
    parser.add_argument("--direct-only", action="store_true")
    parser.add_argument("--quiet", action="store_true", help="Wait for a nearby speaker")
    parser.add_argument("--decline", action="store_true", help="Decline private invitations")
    try:
        asyncio.run(main(parser.parse_args()))
    except KeyboardInterrupt:
        pass
    except Exception as exc:
        sys.exit(f"AC disconnected ({type(exc).__name__})")
