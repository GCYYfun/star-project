import asyncio
import json

import pytest
from aiohttp import ClientSession
from aiohttp.test_utils import TestClient, TestServer
from star_gateway import model_app
from star_model import ChatCompletions, Chunk, Model, ModelError, OpenAIResponses, Request, Usage

AUTH = {"Authorization": "Bearer local"}
CHAT = "/v1/chat/completions"
TEXT = {"role": "user", "content": "hello"}
GEMINI = "/v1beta/models/demo:streamGenerateContent?alt=sse"


class Fragments:
    def __init__(self, *parts):
        self.parts = parts

    async def stream(self, request):
        for part in self.parts:
            if part is None:
                raise ModelError("sensitive upstream diagnostic")
            yield part


def client(*parts):
    return TestClient(TestServer(model_app(Model(Fragments(*parts)), token="local")))


@pytest.mark.parametrize("streaming", [True, False])
async def test_provider_diagnostics_never_include_untrusted_error_text(caplog, streaming):
    async with client("first", None) as gateway:
        async with gateway.post(
            CHAT, json={"model": "demo", "messages": [TEXT], "stream": streaming}, headers=AUTH
        ) as response:
            assert response.status == (200 if streaming else 502)
            assert "sensitive upstream diagnostic" not in await response.text()
    assert "reason=provider_error" in caplog.text
    assert "sensitive upstream diagnostic" not in caplog.text


@pytest.mark.parametrize("streaming", [True, False])
async def test_sdk_to_gateway(streaming):
    async with client("星", "渡\n号") as gateway, ClientSession() as session:
        endpoint = str(gateway.make_url(CHAT))
        sdk = Model(ChatCompletions(session, endpoint, "demo", "local", streaming=streaming))
        request = Request.prompt("hi")
        assert await sdk.generate(request) == "星渡\n号"
        parts = [part async for part in sdk.stream(request)]
        assert parts == (["星", "渡\n号"] if streaming else ["星渡\n号"])
        with pytest.raises(ModelError, match="upstream_http_401"):
            await Model(ChatCompletions(session, endpoint, "demo", "wrong")).generate(request)


async def test_responses_sdk_text_to_gateway(monkeypatch):
    async with client("星", "港") as gateway, ClientSession() as session:
        monkeypatch.setattr("star_model.openai._BASE", str(gateway.make_url("/v1")))
        sdk = Model(OpenAIResponses(session, "local", default_model="demo"))
        assert [p async for p in sdk.stream(Request.prompt("hi"))] == ["星", "港"]


async def test_chat_first_delta_before_model_finishes():
    resume = asyncio.Event()

    class Pausing:
        async def stream(self, request):
            yield "first"
            await resume.wait()
            yield "last"

    async with (
        TestServer(model_app(Model(Pausing()), token="local")) as server,
        ClientSession() as session,
    ):
        sdk = Model(ChatCompletions(session, str(server.make_url(CHAT)), "demo", "local"))
        stream = sdk.stream(Request.prompt("hi"))
        async with asyncio.timeout(2):
            try:
                assert await anext(stream) == "first"
            finally:
                resume.set()
            assert [part async for part in stream] == ["last"]


@pytest.mark.parametrize(
    ("streaming", "parts", "reason"),
    [
        (True, [None], "upstream_http_502"),
        (True, [""], "upstream_http_502"),
        (True, ["partial", None], "upstream_stream_error"),
        (False, [], "upstream_http_502"),
        (False, ["partial", None], "upstream_http_502"),
    ],
)
async def test_sdk_failure_is_never_partial_success(streaming, parts, reason):
    async with client(*parts) as gateway, ClientSession() as session:
        sdk = Model(
            ChatCompletions(
                session, str(gateway.make_url(CHAT)), "demo", "local", streaming=streaming
            )
        )
        with pytest.raises(ModelError, match=reason):
            await sdk.generate(Request.prompt("hi"))


async def frames(response):
    assert response.status == 200 and response.content_type == "text/event-stream"
    wire = await response.text()
    assert "sensitive" not in wire
    for record in wire.strip().split("\n\n"):
        *names, data = record.splitlines()
        value = data.removeprefix("data: ")
        item = json.loads(value) if value != "[DONE]" else value
        if names:
            assert names == ["event: " + item["type"]]
        yield item


async def test_chat_chunks():
    async with client("星", "港") as gateway:
        body = {"messages": [TEXT], "model": "demo", "stream": True}
        r = await gateway.post(CHAT, json=body, headers=AUTH)
        *chunks, end = [f async for f in frames(r)]
        assert end == "[DONE]"
        assert len({chunk["id"] for chunk in chunks}) == 1
        assert all(chunk["object"] == "chat.completion.chunk" for chunk in chunks)
        assert chunks[0]["choices"][0]["delta"]["role"] == "assistant"
        assert chunks[-1]["choices"][0]["finish_reason"] == "stop"


async def test_native_partial_failure_preserves_legacy_error():
    async with client("partial", None) as gateway:
        r = await gateway.post(
            "/star/v1/generate", json={"messages": [TEXT], "stream": True}, headers=AUTH
        )
        wire = await r.text()
        assert wire.endswith('event: error\ndata: {"error":"model_failed"}\n\n')
        assert "sensitive" not in wire and "[DONE]" not in wire


@pytest.mark.parametrize(
    ("path", "payload", "terminator"),
    [
        ("/v1/responses", {"model": "demo", "input": "hi", "stream": True}, "response.failed"),
        (
            "/v1/messages",
            {"model": "demo", "messages": [TEXT], "max_tokens": 8, "stream": True},
            "error",
        ),
        (GEMINI, {"contents": [{"parts": [{"text": "hi"}]}]}, None),
    ],
)
async def test_partial_failure_has_error_without_success_terminator(path, payload, terminator):
    async with client("partial", None) as gateway:
        r = await gateway.post(path, json=payload, headers=AUTH)
        chunks = [f async for f in frames(r)]
        assert chunks[-1].get("type") == terminator
        assert "error" in chunks[-1].get("response", chunks[-1])
        assert all(c.get("type") not in ("response.completed", "message_stop") for c in chunks)


async def test_responses_sequence():
    body = {"model": "demo", "input": "hi", "stream": True}
    async with client("星", "港") as gateway:
        r = await gateway.post("/v1/responses", json=body, headers=AUTH)
        chunks = [f async for f in frames(r)]
    assert [f["sequence_number"] for f in chunks] == list(range(len(chunks)))
    assert [f["type"] for f in chunks] == [
        "response.created",
        "response.in_progress",
        "response.output_item.added",
        "response.content_part.added",
        "response.output_text.delta",
        "response.output_text.delta",
        "response.output_text.done",
        "response.content_part.done",
        "response.output_item.done",
        "response.completed",
    ]
    assert chunks[-1]["response"]["id"] == chunks[0]["response"]["id"]
    [item] = chunks[-1]["response"]["output"]
    assert item["id"] == chunks[2]["item"]["id"] == chunks[4]["item_id"]
    assert item["content"][0]["text"] == "星港"


async def test_messages_sequence():
    body = {"model": "demo", "messages": [TEXT], "max_tokens": 15, "stream": True}
    async with client("星", "港") as gateway:
        r = await gateway.post("/v1/messages", json=body, headers=AUTH)
        chunks = [f async for f in frames(r)]
    assert [f["type"] for f in chunks] == [
        "message_start",
        "content_block_start",
        "content_block_delta",
        "content_block_delta",
        "content_block_stop",
        "message_delta",
        "message_stop",
    ]
    assert chunks[2]["delta"] == {"type": "text_delta", "text": "星"}
    assert chunks[-2]["delta"]["stop_reason"] == "end_turn"
    assert chunks[0]["message"]["usage"] == {}
    assert chunks[-2]["usage"] == {}


async def test_messages_usage_is_cumulative_and_available_before_first_text():
    body = {"model": "demo", "messages": [TEXT], "max_tokens": 15, "stream": True}
    opening = Usage(input_tokens=44, output_tokens=0)
    final = Usage(input_tokens=44, output_tokens=9, total_tokens=62)
    async with client(Chunk(usage=opening), "星", "港", Chunk(usage=final)) as gateway:
        result = await gateway.post("/v1/messages", json=body, headers=AUTH)
        chunks = [f async for f in frames(result)]
    assert chunks[0]["message"]["usage"] == {"input_tokens": 44, "output_tokens": 0}
    assert chunks[-2]["usage"] == {"input_tokens": 44, "output_tokens": 9}


async def test_gemini_chunks():
    async with client("星", "港") as gateway:
        body = {"contents": [{"role": "user", "parts": [{"text": "渡船"}]}]}
        r = await gateway.post(GEMINI, json=body, headers={"x-goog-api-key": "local"})
        chunks = [f["candidates"][0] async for f in frames(r)]
    assert chunks[-1]["finishReason"] == "STOP"
    assert "".join(c["content"]["parts"][0]["text"] for c in chunks if "content" in c) == "星港"
