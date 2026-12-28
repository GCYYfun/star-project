"""A two-hop matrix: SDK → gateway → different SDK → gateway → independent provider."""

import pytest
from aiohttp import ClientSession
from aiohttp.test_utils import TestClient, TestServer
from star_gateway import model_app
from star_model import (
    AnthropicMessages,
    AssistantCalls,
    Call,
    ChatCompletions,
    Chunk,
    Function,
    GeminiContent,
    Message,
    Model,
    NamedTool,
    Request,
    ResponsesAPI,
    StarLanguage,
    ToolResult,
    Usage,
)

ADAPTERS = {
    StarLanguage: "/star/v1/generate",
    ChatCompletions: "/v1/chat/completions",
    ResponsesAPI: "/v1/responses",
    AnthropicMessages: "/v1/messages",
    GeminiContent: "/v1beta/models",
}
QUERY = Message(role="user", content="两处潮位如何？")
TOOL = Function(
    name="measure",
    parameters={
        "type": "object",
        "properties": {"point": {"type": "string"}},
        "required": ["point"],
        "additionalProperties": False,
    },
)
A = Call(id="req_A", name="measure", arguments={"point": "tower"})
B = Call(id="req_B", name="measure", arguments={"point": "mill"})
HEADERS = {"Authorization": "Bearer local"}


class Reader:
    def __init__(self):
        self.requests = []

    async def stream(self, request):
        self.requests.append(request)
        if isinstance(request.messages[-1], ToolResult):
            yield "风车旁高出两米。"
            return
        # First test a pure function response, then a mixed response.
        if request.tool_choice == "required":
            yield "我去看看。"
        yield Chunk(calls=(A, B), usage=Usage(input_tokens=9, output_tokens=7))


def client(session, server, adapter):
    extra = {"request_usage": True} if adapter is ChatCompletions else {}
    return Model(
        adapter(session, str(server.make_url(ADAPTERS[adapter])), "demo", "local", **extra)
    )


@pytest.mark.parametrize("front", ADAPTERS)
@pytest.mark.parametrize("upstream", ADAPTERS)
async def test_two_hop_streaming_and_correlated_follow_up(front, upstream):
    provider = Reader()
    async with (
        ClientSession() as session,
        TestServer(model_app(Model(provider), token="local")) as origin,
        TestServer(model_app(client(session, origin, upstream), token="local")) as proxy,
    ):
        sdk = client(session, proxy, front)
        first = Request(messages=(QUERY,), tools=(TOOL,), tool_choice=NamedTool(name="measure"))
        answer = await sdk.complete(first)
        assert answer.calls == (A, B) and not answer.text
        assert answer.usage.input_tokens == 9 and answer.usage.output_tokens == 7
        assert provider.requests[0].tools == (TOOL,)
        assert provider.requests[0].tool_choice == first.tool_choice

        # Parallel results do not have to arrive in declaration order.
        history = (QUERY, answer.message, B.result("6"), A.result("4"))
        result = await sdk.complete(Request(messages=history, tools=(TOOL,)))
        assert result.text == "风车旁高出两米。" and not result.calls
        assert provider.requests[1].messages == history

        mixed = await sdk.complete(
            Request(messages=(QUERY,), tools=(TOOL,), tool_choice="required")
        )
        assert mixed.message == AssistantCalls(content="我去看看。", calls=(A, B))
        assert provider.requests[2].tool_choice == "required"


DEFINITION = TOOL.model_dump()
STATIONS = [
    ("/v1/responses", {"input": "height", "tools": [{"type": "function", **DEFINITION}]}),
    (
        "/v1/chat/completions",
        {"messages": [QUERY.model_dump()], "tools": [{"type": "function", "function": DEFINITION}]},
    ),
    ("/star/v1/generate", {"messages": [QUERY.model_dump()], "tools": [DEFINITION]}),
    (
        "/v1/messages",
        {
            "messages": [QUERY.model_dump()],
            "max_tokens": 64,
            "tools": [{"name": "measure", "input_schema": TOOL.parameters}],
        },
    ),
    (
        "/v1beta/models/demo:generateContent",
        {
            "contents": [{"parts": [{"text": "height"}]}],
            "tools": [
                {
                    "functionDeclarations": [
                        {
                            "name": "measure",
                            "parameters": {
                                "type": "OBJECT",
                                "properties": {"point": {"type": "STRING"}},
                                "required": ["point"],
                                "additionalProperties": False,
                            },
                        }
                    ]
                }
            ],
        },
    ),
]


@pytest.mark.parametrize(("path", "payload"), STATIONS)
async def test_nonstreaming_has_exactly_two_calls_and_no_invented_message(path, payload):
    provider = Reader()
    async with TestClient(TestServer(model_app(Model(provider), token="local"))) as http:
        data = payload if path.startswith("/v1beta") else {"model": "demo", **payload}
        async with http.post(path, json=data, headers=HEADERS) as response:
            assert response.status == 200
            result = await response.json()
        assert provider.requests[0].tools == (TOOL,)
        if path == "/v1/responses":
            assert [i["call_id"] for i in result["output"]] == ["req_A", "req_B"]
        elif path == "/v1/chat/completions":
            [choice] = result["choices"]
            assert choice["finish_reason"] == "tool_calls"
            assert [c["id"] for c in choice["message"]["tool_calls"]] == ["req_A", "req_B"]
        elif path == "/star/v1/generate":
            assert [c["id"] for c in result["calls"]] == ["req_A", "req_B"]
        elif path == "/v1/messages":
            assert result["stop_reason"] == "tool_use"
            assert [part["id"] for part in result["content"]] == ["req_A", "req_B"]
        else:
            parts = result["candidates"][0]["content"]["parts"]
            assert [part["functionCall"]["id"] for part in parts] == ["req_A", "req_B"]


async def test_missing_duplicate_and_ambiguous_history_is_rejected_before_upstream():
    provider = Reader()
    async with TestClient(TestServer(model_app(Model(provider), token="local"))) as http:
        use = {"functionCall": {"name": "read", "args": {}}}
        gemini = {
            "contents": [
                {"role": "model", "parts": [use, use]},
                {
                    "role": "user",
                    "parts": [{"functionResponse": {"name": "read", "response": {"output": "hi"}}}],
                },
            ]
        }
        for path, body in [
            ("/v1beta/models/demo:generateContent", gemini),
            (
                "/v1/responses",
                {
                    "model": "demo",
                    "input": [{"type": "function_call_output", "call_id": "other", "output": "x"}],
                },
            ),
            (
                "/v1/chat/completions",
                {
                    "model": "demo",
                    "messages": [QUERY.model_dump()],
                    "tool_choice": {"type": "function", "function": {"name": "absent"}},
                },
            ),
            (
                "/v1/messages",
                {
                    "model": "demo",
                    "max_tokens": 32,
                    "messages": [
                        {
                            "role": "user",
                            "content": [
                                {"type": "tool_use", "id": "1", "name": "read", "input": {}}
                            ],
                        }
                    ],
                },
            ),
        ]:
            async with http.post(path, json=body, headers=HEADERS) as response:
                assert response.status == 400
        assert not provider.requests


@pytest.mark.parametrize("field", ["parametersJsonSchema", "parameters_json_schema", "parameters"])
def test_gemini_parameter_aliases_preserve_validation_and_reject_duplicates(field):
    from star_gateway.formats import Gemini

    declaration = {"name": "measure", field: TOOL.parameters}
    body = {
        "contents": [{"parts": [{"text": "hello"}]}],
        "tools": [{"functionDeclarations": [declaration]}],
    }
    prompt = Gemini.model_validate(body).normalize("demo")
    assert prompt.tools[0].parameters == TOOL.parameters
    other = "parameters" if field != "parameters" else "parameters_json_schema"
    declaration[other] = {"type": "object"}
    with pytest.raises(ValueError):
        Gemini.model_validate(body)
