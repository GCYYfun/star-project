"""Black-box peer, run only under an independently installed swp-websocket 0.1.

This file deliberately cannot import any Star Space package.
"""

import asyncio
import json
import sys

from swp_websocket import Client, Credential, EventBinding, Router, ToolBinding

point = {
    "type": "object",
    "required": ["n"],
    "properties": {"n": {"type": "integer"}},
    "additionalProperties": False,
}
contract = dict(
    name="score",
    revision="1",
    description="Read the new score",
    input_schema=point,
    output_schema=point,
    update={"mode": "snapshot", "schema": point},
)


def change(direction):
    return dict(
        name="score.changed",
        revision="1",
        description="New score",
        direction=direction,
        schema=point,
    )


async def consumer(url):
    items = []
    for attempt in range(2):
        async with Client(
            url, identity="reader", token="read-only", events=[EventBinding(change("accepts"))]
        ) as client:
            entries = await client.list_capabilities("judge")
            tool = await client.get_capability("judge", "tool", "score", "1")
            event = await client.get_capability(
                "judge", "event", "score.changed", "1", direction="emits"
            )
            call = await client.start_action(
                "judge", "score", "1", "increment", {"n": 3}, action_id="turn-1"
            )
            items.append([o async for o in call])
            if attempt == 0:
                message = await client.next_event()
    print(json.dumps([entries, tool, event, items, message]), flush=True)


async def server():
    async def handler(ctx, params):
        await ctx.accepted("working")
        await ctx.running(params)
        return {"n": params["n"] + 1}

    async with Router(
        [
            Credential("reader", "read-only", frozenset(["judge"])),
            Credential("judge", "issuer", frozenset(["reader"])),
        ]
    ) as router:
        async with Client(
            router.uri,
            identity="judge",
            token="issuer",
            tools=[ToolBinding(contract, handler)],
            events=[EventBinding(change("accepts")), EventBinding(change("emits"))],
        ) as client:
            print(router.uri, flush=True)
            event = await client.next_event()
            await client.emit_event("reader", "score.changed", "1", {"n": 9}, refs=["turn-1"])
            print(json.dumps(event), flush=True)
            await asyncio.to_thread(sys.stdin.readline)


async def visit(url):
    config = json.loads(sys.stdin.readline())
    async with Client(
        url,
        identity=config["identity"],
        token=config["ticket"],
        events=[EventBinding(c) for c in config["accepts"]],
    ) as visitor:
        entries = await visitor.list_capabilities("world")
        assert {"world.join", "world.observe"} <= {v["name"] for v in entries["tools"]}
        joined = await visitor.call("world", "world.join", "1", "enter", {"name": "远行者"})
        assert joined["status"] == "completed", joined
        view = await visitor.call("world", "world.observe", "1", "inspect", {})
        assert any(p["name"] == "远行者" for p in view["data"]["players"])
        while True:
            notice = await visitor.next_event()
            data = notice["payload"]["content"]
            if data["name"] == "harbor.snapshot" and data["data"]["players"]:
                break
        profile = await visitor.call("inbox", "link.profile", "1", "read", {})
        assert profile["data"]["name"] == "远行者"
        print(
            json.dumps({"ship": view["data"]["ship"], "online": len(view["data"]["players"])}),
            flush=True,
        )


async def main():
    async with asyncio.timeout(12):
        if len(sys.argv) == 1:
            await server()
        elif sys.argv[1] == "visit":
            await visit(sys.argv[2])
        else:
            await consumer(sys.argv[1])


asyncio.run(main())
