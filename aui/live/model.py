"""One Chat action, streamed through Star Model and OpenAI Responses."""

import asyncio
import json
import signal
import sys
import time
from contextlib import aclosing

from aiohttp import (
    ClientError,
    ClientRequest,
    ClientSession,
    ClientTimeout,
    DummyCookieJar,
    TCPConnector,
    TraceConfig,
)
from opening import text_first
from star_model import Message, Model, ModelError, OpenAIResponses, Request
from yarl import URL

API_ORIGIN = URL("https://api.openai.com/")


def make_request(setup: dict, data: dict) -> Request:
    messages = [Message(role="system", content=setup["instructions"])]
    for pair in data["history"]:
        messages.extend(
            (
                Message(role="user", content=pair["user"]),
                Message(role="assistant", content=pair["assistant"]),
            )
        )
    messages.append(Message(role="user", content=data["question"]))
    return Request(messages=tuple(messages), model=setup["model"])


async def respond(model: Model, request: Request) -> None:
    async with (
        asyncio.timeout(90),
        aclosing(model.stream(request)) as stream,
    ):
        async for delta in stream:
            print(json.dumps(delta, ensure_ascii=False), flush=True)


async def preconnect(connector: TCPConnector) -> None:
    # Only establish the pooled TCP/TLS connection. No HTTP message is sent,
    # so a fast submit need not wait for (or discard) a HEAD response.
    request = ClientRequest("POST", API_ORIGIN)
    try:
        connection = await connector.connect(
            request, traces=[], timeout=ClientTimeout(connect=4, sock_connect=4)
        )
        connection.release()
    except (ClientError, TimeoutError):
        pass  # A cold connection is still valid for the one real POST.


def response_session(
    connector: TCPConnector, effort: str, *, continuation: bool = False
) -> ClientSession:
    trace = TraceConfig()

    async def reused(_session, ctx, _params):
        ctx.reused = True

    async def sent(_session, ctx, params):
        if params.method == "POST":
            print(
                json.dumps(
                    {
                        "stage": "sent",
                        "continuation": continuation,
                        "reused": getattr(ctx, "reused", False),
                    }
                ),
                flush=True,
            )

    async def headers(_session, _ctx, params):
        if params.method == "POST":
            print(
                json.dumps(
                    {
                        "stage": "headers",
                        "status": params.response.status,
                        "continuation": continuation,
                    }
                ),
                flush=True,
            )

    trace.on_connection_reuseconn.append(reused)
    trace.on_request_headers_sent.append(sent)
    trace.on_request_end.append(headers)

    def encode(body: dict) -> str:
        # Per-session effort stays fixed even when the two streams overlap.
        return json.dumps({**body, "reasoning": {"effort": effort}}, ensure_ascii=False)

    return ClientSession(
        connector=connector,
        connector_owner=False,
        cookie_jar=DummyCookieJar(),
        json_serialize=encode,
        trace_configs=[trace],
    )


async def run_responses(setup: dict, reader: asyncio.StreamReader) -> None:
    async with TCPConnector(keepalive_timeout=60) as connector:
        ready = time.monotonic_ns()
        async with response_session(connector, "none") as quick:
            async with asyncio.TaskGroup() as group:
                warm = group.create_task(preconnect(connector)) if setup["prewarm"] else None
                line = await reader.readline()
                if warm:
                    warm.cancel()  # Never wait behind a speculative connection.
            if not line:
                return
            ready_for_ms = (time.monotonic_ns() - ready) // 1_000_000
            data = json.loads(line)
            effort = data["effort"]
            if effort not in ("low", "medium", "high"):
                raise ModelError("invalid_effort")
            split = setup.get("textFirst") is True
            request = make_request(setup, data)
            print(json.dumps({"readyForMs": ready_for_ms}), flush=True)
            async with response_session(connector, effort, continuation=split) as session:
                full = Model(OpenAIResponses(session, data["apiKey"]))
                if split:
                    async with asyncio.timeout(90):
                        await text_first(
                            Model(OpenAIResponses(quick, data["apiKey"])),
                            full,
                            request,
                            progressive=setup.get("progressive") is True,
                        )
                else:
                    await respond(full, request)


async def main() -> None:
    task = asyncio.current_task()
    assert task
    loop = asyncio.get_running_loop()
    loop.add_signal_handler(signal.SIGTERM, task.cancel)
    # An async pipe lets shutdown interrupt a standby reader, including on parent EOF.
    reader = asyncio.StreamReader(limit=262144)
    transport, _ = await loop.connect_read_pipe(
        lambda: asyncio.StreamReaderProtocol(reader), sys.stdin
    )
    try:
        setup = json.loads(await reader.readline())
        await run_responses(setup, reader)
    finally:
        transport.close()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except (Exception, asyncio.CancelledError):
        # Never relay requests, provider output or credentials to the browser.
        sys.exit(1)
