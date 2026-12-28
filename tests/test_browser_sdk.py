"""Real Python ↔ TypeScript full-duplex WebSocket interoperability."""

import asyncio
import shutil
from pathlib import Path

import pytest
from star_gateway import listen, router_app
from star_world_protocol import (
    Catalog,
    Client,
    Credential,
    DeliveryError,
    Event,
    Executor,
    Router,
    Tool,
)

ROOT = Path(__file__).resolve().parents[1]


@pytest.mark.skipif(
    not shutil.which("node")
    or not (ROOT / "packages/star-world-protocol/typescript/dist/index.js").exists(),
    reason="run pnpm --filter @star/swp build before testing the TypeScript SDK",
)
async def test_two_way_websocket_provider_and_caller():
    hub = Router(
        [
            Credential("station", "station-once", frozenset({"observer"})),
            Credential("observer", "obs", frozenset({"station"})),
        ]
    )
    schema = {
        "type": "object",
        "properties": {"n": {"type": "integer"}},
        "required": ["n"],
        "additionalProperties": False,
    }
    event = dict(name="tide.reading", description="Reading", revision="1", schema=schema)
    spec = dict(
        name="tide.offset",
        revision="1",
        description="Apply correction",
        input_schema=schema,
        output_schema=schema,
    )
    called = []

    async def offset(action, params):
        called.append(action.id)
        await action.accepted("working")
        return {"n": params["n"] + 4}

    async with asyncio.timeout(24), listen(router_app(hub), 0) as port:
        url = f"ws://127.0.0.1:{port}/swp"
        async with Client(
            url,
            identity="observer",
            token="obs",
            tools=[Tool(spec, offset)],
            events=[Event({**event, "direction": d}) for d in ("emits", "accepts")],
        ) as observer:
            node = await asyncio.create_subprocess_exec(
                "node",
                str(ROOT / "tests/interop/typescript.mjs"),
                url,
                stdout=asyncio.subprocess.PIPE,
            )
            try:
                assert await node.stdout.readline() == b"ready\n"
                catalog = await observer.list_capabilities("station")
                assert [t["name"] for t in catalog["tools"]] == ["tide.scale"]
                runs = []
                for _ in range(2):
                    stream = await observer.start_action(
                        "station", "tide.scale", "1", "check", {"n": 7}, action_id="again"
                    )
                    runs.append([item async for item in stream])
                assert runs[0] == runs[1] and len(called) == 1
                assert [item["status"] for item in runs[0]] == ["accepted", "running", "completed"]
                assert runs[0][-1]["data"] == {"n": 11}
                notice = await observer.next_event()
                assert notice.content["refs"] == ["again"] and notice.content["data"] == {"n": 11}
                await observer.emit_event("station", "tide.reading", "1", {"n": 11})
                assert await node.stdout.readline() == b"done\n"
                assert await node.wait() == 0
            finally:
                if node.returncode is None:
                    node.terminate()
                    await node.wait()


@pytest.mark.skipif(
    not shutil.which("node")
    or not (ROOT / "packages/star-world-protocol/typescript/dist/index.js").exists(),
    reason="build @star/swp before testing the TypeScript SDK",
)
async def test_websocket_watch():
    hub = Router(
        [
            Credential(name, name, frozenset({"py", "node", "old"} - {name}))
            for name in ("py", "node", "old")
        ]
    )
    event = dict(name="tide", revision="1", description="Reading")
    enabled = True
    catalog = Catalog(
        events=[Event(dict(event, direction=d)) for d in ("accepts", "emits")],
        visible=lambda _, entry: enabled or entry.spec["direction"] == "emits",
    )
    async with asyncio.timeout(18), listen(router_app(hub), 0) as port:
        url = f"ws://127.0.0.1:{port}/swp"
        async with (
            Client(
                url, identity="py", token="py", executor=Executor(catalog), capability_watch=True
            ) as peer,
            Client(url, identity="old", token="old") as legacy,
        ):
            with pytest.raises(DeliveryError, match="unsupported_operation"):
                await peer.watch_capabilities("old")
            assert len((await legacy.list_capabilities("py"))["events"]) == 2
            node = await asyncio.create_subprocess_exec(
                "node", str(ROOT / "tests/interop/watch.mjs"), url, stdout=asyncio.subprocess.PIPE
            )
            try:
                assert await node.stdout.readline() == b"ready\n"
                notices = asyncio.Queue()
                initial = await peer.watch_capabilities(
                    "node", lambda _, v, d: notices.put_nowait((v, d))
                )
                assert initial["tools"][0]["name"] == "sample.read"
                for enabled in (False, True):
                    sent = await peer.publish_capabilities()
                    assert list(sent) == ["node"]
                    view, change = await notices.get()
                    assert bool(view["tools"]) == enabled
                    assert change["version"] == (2 if enabled else 1)
                assert await node.wait() == 0
            finally:
                if node.returncode is None:
                    node.terminate()
                    await node.wait()
