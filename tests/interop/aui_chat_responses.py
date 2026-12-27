"""Exercise the actual Star Model adapter against an isolated loopback SSE peer."""

import asyncio
import json
import os
import sys
from pathlib import Path
from unittest.mock import patch

from aiohttp import ClientSession, web
from aiohttp.test_utils import TestServer

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "aui/live"))
import model  # noqa: E402

folder = Path(os.environ["TMPDIR"])


async def head(request: web.Request) -> web.Response:
    assert "Authorization" not in request.headers
    assert not await request.read()
    (folder / "warm").touch()
    return web.Response()


async def answer(request: web.Request) -> web.StreamResponse:
    assert request.headers.get("Authorization") == "Bearer offline-only-test-value"
    plan = json.loads((folder / "plan.json").read_text())
    body = await request.json()
    if "next" in plan and body["reasoning"]["effort"] != "none":
        plan = plan["next"]
    prefix = folder / plan["key"]
    with (folder / "requests").open("a") as log:
        log.write("POST\n")
    prefix.with_suffix(".body").write_text(json.dumps(body))
    if plan.get("denied"):
        return web.json_response({"error": "PRIVATE DETAIL"}, status=401)
    response = web.StreamResponse(headers={"Content-Type": "text/event-stream"})
    await response.prepare(request)

    async def event(kind: str, **data) -> None:
        message = json.dumps({"type": "response." + kind, **data})
        await response.write(f"data: {message}\n\n".encode())

    await event("created")
    for text in plan["steps"]:
        if text is None or isinstance(text, dict):
            barrier = prefix if text is None else folder / text["barrier"]
            barrier.with_suffix(".paused").touch()
            # The browser test releases the stream from a different process.
            for _ in range(1500):
                if barrier.with_suffix(".resume").exists():
                    break
                await asyncio.sleep(0.01)
            else:
                raise TimeoutError("missing browser release")
        else:
            await event("output_text.delta", delta=text)
    if not plan.get("truncated"):
        await event("completed", response={"status": "completed"})
    return response


async def run() -> None:
    assert "OPENAI_API_KEY" not in os.environ
    app = web.Application()
    app.router.add_head("/", head)
    app.router.add_post("/v1/responses", answer)
    async with TestServer(app) as peer:
        # Route both client methods to this in-process server. Production has no URL override.
        def local_head(session, url, **kwargs):
            assert url == "https://api.openai.com/"
            assert kwargs["allow_redirects"] is False
            return session.request("HEAD", peer.make_url("/"), **kwargs)

        def local_post(session, url, **kwargs):
            assert url == "https://api.openai.com/v1/responses"
            assert kwargs["allow_redirects"] is False
            return session.request("POST", peer.make_url("/v1/responses"), **kwargs)

        with (
            patch.object(ClientSession, "head", local_head),
            patch.object(ClientSession, "post", local_post),
        ):
            await model.main()


if __name__ == "__main__":
    asyncio.run(run())
