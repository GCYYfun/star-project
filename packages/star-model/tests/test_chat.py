import json

import pytest
from aiohttp import ClientSession, web
from aiohttp.test_utils import TestServer
from star_model import ChatCompletions, Model, ModelError, Request


@pytest.mark.parametrize("complete", [True, False])
async def test_chat_adapter_over_http(complete):
    async def respond(request):
        body = await request.json()
        assert body["model"] == "example" and body["stream"]
        assert request.headers["Authorization"] == "Bearer token"
        data = 'data: {"choices":[{"delta":{"content":"A"}}]}\n\n'
        return web.Response(
            text=data + ("data: [DONE]\n\n" if complete else ""), content_type="text/event-stream"
        )

    app = web.Application()
    app.router.add_post("/chat", respond)
    async with TestServer(app) as server, ClientSession() as session:
        provider = ChatCompletions(session, str(server.make_url("/chat")), "example", "token")
        model = Model(provider)
        if complete:
            assert await model.generate(Request.prompt("hi")) == "A"
        else:
            with pytest.raises(ModelError, match="incomplete"):
                await model.generate(Request.prompt("hi"))


@pytest.mark.parametrize(
    ("streaming", "choice", "reason"),
    [
        (True, {"delta": {}}, "incomplete_stream"),
        (True, {"delta": {"content": "partial"}, "finish_reason": "length"}, "incomplete_stream"),
        (True, {"delta": {"content": 123}}, "invalid_upstream_text"),
        (True, {"delta": {"refusal": "private"}}, "model_refusal"),
        (True, {"delta": {"tool_calls": [{}]}}, "unsupported_upstream_output"),
        (False, {"message": {"content": ""}}, "invalid_upstream_text"),
        (
            False,
            {"message": {"content": "partial"}, "finish_reason": "content_filter"},
            "incomplete_stream",
        ),
        (False, {"message": {"role": "user", "content": "private"}}, "unsupported_upstream_output"),
    ],
)
async def test_bad_chat_response_is_never_success(streaming, choice, reason):
    async def respond(request):
        assert (await request.json())["stream"] == streaming
        payload = {"choices": [choice]}
        if not streaming:
            return web.json_response(payload)
        return web.Response(
            text=f"data: {json.dumps(payload)}\n\ndata: [DONE]\n\n",
            content_type="text/event-stream",
        )

    app = web.Application()
    app.router.add_post("/chat", respond)
    async with TestServer(app) as server, ClientSession() as session:
        provider = ChatCompletions(
            session, str(server.make_url("/chat")), "demo", streaming=streaming
        )
        with pytest.raises(ModelError, match=f"^{reason}$"):
            await Model(provider).generate(Request.prompt("hi"))
