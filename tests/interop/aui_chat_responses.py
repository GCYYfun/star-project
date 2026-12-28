"""Exercise the actual Star Model adapter against an isolated loopback SSE peer."""

import asyncio
import json
import os
import sys
from pathlib import Path
from unittest.mock import patch

from aiohttp import ClientSession, TCPConnector, web
from aiohttp.test_utils import TestServer

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "aui/live"))
import model  # noqa: E402

folder = Path(os.environ["TMPDIR"])


def phase(name: str) -> None:
    with (folder / "phases").open("a") as log:
        log.write(f"{os.getpid()} {name}\n")


async def pause(waiting: Path, release: Path, request: web.Request) -> None:
    await asyncio.to_thread(waiting.touch)
    for _ in range(1500):
        if await asyncio.to_thread(release.exists):
            return
        if request.transport is None or request.transport.is_closing():
            raise asyncio.CancelledError
        await asyncio.sleep(0.01)
    raise TimeoutError("missing browser release")


async def unexpected(request: web.Request) -> web.Response:
    # Count even an anonymous HEAD as traffic before the first real POST.
    with (folder / "requests").open("a") as log:
        log.write("UNEXPECTED\n")
    return web.Response(status=400)


async def answer(request: web.Request) -> web.StreamResponse:
    assert request.headers.get("Authorization") == "Bearer offline-only-test-value"
    plan = json.loads((folder / "plan.json").read_text())
    body = await request.json()
    if "next" in plan and body["reasoning"]["effort"] != "none":
        plan = plan["next"]
    prefix = folder / plan["key"]
    phase("turn")
    with (folder / "requests").open("a") as log:
        log.write("POST\n")
    prefix.with_suffix(".pid").write_text(str(os.getpid()))
    prefix.with_suffix(".body").write_text(json.dumps(body))
    try:
        return await stream_answer(request, prefix, plan)
    finally:
        prefix.with_suffix(".closed").touch()


async def stream_answer(request: web.Request, prefix: Path, plan: dict) -> web.StreamResponse:
    if plan.get("denied"):
        return web.json_response({"error": "PRIVATE DETAIL"}, status=401)
    if plan.get("holdHeaders"):
        await pause(
            prefix.with_suffix(".waiting-headers"), prefix.with_suffix(".release-headers"), request
        )
    response = web.StreamResponse(headers={"Content-Type": "text/event-stream"})
    await response.prepare(request)

    async def event(kind: str, **data) -> None:
        message = json.dumps({"type": "response." + kind, **data})
        await response.write(f"data: {message}\n\n".encode())

    await event("created")
    await event("reasoning_summary_text.delta", delta="PRIVATE PREVIEW")
    output = []
    for text in plan["steps"]:
        if text is None or isinstance(text, dict) and "barrier" in text:
            barrier = prefix if text is None else folder / text["barrier"]
            await pause(barrier.with_suffix(".paused"), barrier.with_suffix(".resume"), request)
        elif isinstance(text, str):
            await event("output_text.delta", delta=text)
        elif "wait" in text:
            name = text["wait"]
            await pause(
                prefix.with_suffix(f".waiting-{name}"),
                prefix.with_suffix(f".release-{name}"),
                request,
            )
        elif "fail" in text:
            await event("failed", error={"message": "PRIVATE DETAIL"})
            return response
        elif "tool" in text:
            output.append(
                {"type": text["tool"], "name": "example", "call_id": "c1", "arguments": "{}"}
            )
        else:
            raise ValueError("Unexpected test step")
    if not plan.get("truncated"):
        await event("completed", response={"status": "completed", "output": output})
    return response


async def run() -> None:
    assert "OPENAI_API_KEY" not in os.environ
    if (folder / "fail-start").exists():
        sys.exit(2)
    app = web.Application()
    app.router.add_post("/v1/responses", answer)
    app.router.add_route("*", "/{path:.*}", unexpected)
    async with TestServer(app) as peer:
        # The warmup must negotiate a connection without sending an HTTP request.
        assert str(model.API_ORIGIN) == "https://api.openai.com/"
        preconnect = model.preconnect

        async def warm(connector: TCPConnector) -> None:
            await preconnect(connector)
            (folder / "warm").touch()

        def local_post(session, url, **kwargs):
            assert url == "https://api.openai.com/v1/responses"
            assert kwargs["allow_redirects"] is False
            return session.request("POST", peer.make_url("/v1/responses"), **kwargs)

        with (
            patch.object(model, "API_ORIGIN", peer.make_url("/")),
            patch.object(model, "preconnect", warm),
            patch.object(ClientSession, "post", local_post),
        ):
            phase("prepared")
            try:
                await model.main()
            finally:
                phase("closed")


if __name__ == "__main__":
    asyncio.run(run())
