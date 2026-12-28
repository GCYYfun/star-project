import pytest
from aiohttp.test_utils import TestClient, TestServer
from star_gateway import model_app
from star_model import Echo, Model, Request

HEADERS = {"Authorization": "Bearer local"}
PROMPT = {"model": "demo", "messages": [{"role": "user", "content": "渡船"}]}


@pytest.fixture
async def http():
    async with TestClient(TestServer(model_app(Model(Echo()), token="local"))) as client:
        yield client


async def test_native_and_stream(http):
    path = "/star/v1/generate"
    assert (await http.post(path, json=PROMPT)).status == 401
    response = await http.post(path, json=PROMPT, headers=HEADERS)
    assert await response.json() == {"model": "demo", "text": "渡船"}
    stream = await http.post(path, json={**PROMPT, "stream": True}, headers=HEADERS)
    assert await stream.text() == 'data: {"delta": "渡船"}\n\ndata: [DONE]\n\n'


async def test_format_specific_mappings(http):
    chat = await http.post("/v1/chat/completions", json=PROMPT, headers=HEADERS)
    assert (await chat.json())["choices"][0]["message"]["content"] == "渡船"
    responses = await http.post(
        "/v1/responses", json={"model": "demo", "input": "渡船"}, headers=HEADERS
    )
    assert (await responses.json())["output"][0]["content"][0]["text"] == "渡船"
    messages = await http.post(
        "/v1/messages", json={**PROMPT, "max_tokens": 12}, headers={"x-api-key": "local"}
    )
    assert (await messages.json())["content"][0]["text"] == "渡船"


async def test_unsupported_options_are_explicit(http):
    for data in [{"input": "hi", "tools": [{}]}, {"input": "hi", "stream": "true"}, PROMPT]:
        result = await http.post("/v1/responses", json={"model": "test", **data}, headers=HEADERS)
        assert result.status == 400


async def test_gemini_text(http):
    path = "/v1beta/models/demo:generateContent"
    prompt = {"contents": [{"parts": [{"text": "星"}, {"text": "港"}]}]}
    assert (await http.post(path, json=prompt)).status == 401
    resp = await http.post(path, json=prompt, headers={"x-goog-api-key": "local"})
    [candidate] = (await resp.json())["candidates"]
    assert candidate["content"] == {"role": "model", "parts": [{"text": "星港"}]}
    assert candidate["finishReason"] == "STOP"


@pytest.mark.parametrize(
    ("path", "body"),
    [
        ("/v1/chat/completions", {**PROMPT, "max_tokens": True}),
        ("/v1/chat/completions", {**PROMPT, "tools": []}),
        ("/v1/responses", {"model": "demo", "instructions": "system", "input": []}),
        ("/v1/responses", {"model": "demo", "input": "hi", "store": True}),
        ("/v1/messages", {**PROMPT, "max_tokens": 0}),
        (
            "/v1/messages",
            {**PROMPT, "max_tokens": 50, "messages": [{"role": "system", "content": "no"}]},
        ),
        ("/v1beta/models/demo:streamGenerateContent", {"contents": [{"parts": [{"text": "hi"}]}]}),
        ("/v1beta/models/demo:generateContent", {"contents": [{"parts": [{"inlineData": {}}]}]}),
        (
            "/v1beta/models/demo:generateContent",
            {"contents": [{"parts": [{"text": "ok"}]}], "stream": True},
        ),
        (
            "/v1beta/models/demo:generateContent",
            {"model": "other", "contents": [{"parts": [{"text": "ok"}]}]},
        ),
    ],
)
async def test_bad_requests(http, path, body):
    result = await http.post(path, json=body, headers=HEADERS)
    assert result.status == 400
    assert "error" in await result.json()


BLOCKS = [{"type": "text", "text": "星"}, {"type": "text", "text": "港"}]


@pytest.mark.parametrize(
    ("path", "payload"),
    [
        (
            "/v1/chat/completions",
            {
                "model": "demo",
                "max_completion_tokens": 12,
                "messages": [
                    {"role": "developer", "content": "system"},
                    {"role": "user", "content": BLOCKS},
                ],
            },
        ),
        (
            "/v1/responses",
            {
                "model": "demo",
                "max_output_tokens": 12,
                "instructions": "system",
                "input": [
                    {
                        "type": "message",
                        "role": "user",
                        "content": [{"type": "input_text", "text": "星港"}],
                    }
                ],
            },
        ),
        (
            "/v1/messages",
            {
                "model": "demo",
                "max_tokens": 12,
                "system": [{"type": "text", "text": "system"}],
                "messages": [{"role": "user", "content": BLOCKS}],
            },
        ),
        (
            "/v1beta/models/demo:generateContent",
            {
                "generationConfig": {"maxOutputTokens": 12},
                "systemInstruction": {"parts": [{"text": "system"}]},
                "contents": [{"role": "user", "parts": [{"text": "星港"}]}],
            },
        ),
    ],
)
async def test_vendor_requests_normalize_to_one_model_contract(path, payload):
    calls = []

    class Capture:
        async def stream(self, request):
            calls.append(request)
            yield "ok"

    async with TestClient(TestServer(model_app(Model(Capture()), token="local"))) as gateway:
        assert (await gateway.post(path, json=payload, headers=HEADERS)).status == 200
    assert calls == [
        Request(
            model="demo",
            max_tokens=12,
            messages=({"role": "system", "content": "system"}, {"role": "user", "content": "星港"}),
        )
    ]
