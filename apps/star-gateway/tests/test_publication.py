"""One public deployment accepts multiple API formats without changing its upstream."""

import pytest
from aiohttp import ClientSession, web
from aiohttp.test_utils import TestClient, TestServer
from star_gateway import listen, model_app
from star_gateway.__main__ import Settings, serve
from star_gateway.deployment import Published
from star_model import Model, ModelCatalog, ModelRoute

AUTH = {"Authorization": "Bearer caller"}


async def test_models_list_retrieve_and_route_are_bound_to_one_catalog():
    calls = []

    class Backend:
        def __init__(self, brand):
            self.brand = brand

        async def stream(self, request):
            calls.append((self.brand, request.model, request.messages[-1].content))
            yield self.brand

    routes = ModelCatalog(
        [
            ModelRoute("north", Model(Backend("one")), "internal.A", created=5),
            ModelRoute("south", Model(Backend("two")), "internal.B", created=6),
        ],
        default="north",
    )
    async with TestClient(TestServer(model_app(routes, token="caller"))) as client:
        assert (await client.get("/v1/models")).status == 401
        listing = await (await client.get("/v1/models", headers=AUTH)).json()
        expected = [
            {"object": "model", "id": name, "owned_by": "star", "created": i}
            for i, name in enumerate(["north", "south"], 5)
        ]
        assert listing == {"object": "list", "data": expected}
        assert await (await client.get("/v1/models/south", headers=AUTH)).json() == expected[1]
        assert (await client.get("/v1/models/internal.A", headers=AUTH)).status == 404
        for name in ["internal.A", "missing"]:
            assert (
                await client.post("/v1/responses", json={"input": "X", "model": name}, headers=AUTH)
            ).status == 404
        assert not calls
        messages = [{"role": "user", "content": "q"}]
        answer = await client.post(
            "/v1/messages",
            json={"messages": messages, "model": "south", "max_tokens": 10},
            headers=AUTH,
        )
        assert (await answer.json())["model"] == "south"
        result = await client.post("/star/v1/generate", json={"messages": messages}, headers=AUTH)
        assert (await result.json())["text"] == "one"
        chunks = await client.post(
            "/v1/chat/completions",
            headers=AUTH,
            json={"model": "south", "stream": True, "messages": messages},
        )
        text = await chunks.text()
        assert "two" in text and "south" in text and "internal." not in text
        assert calls == [
            ("two", "internal.B", "q"),
            ("one", "internal.A", "q"),
            ("two", "internal.B", "q"),
        ]


async def test_standalone_gateway_accepts_responses_request_for_chat_provider(
    tmp_path, monkeypatch
):
    upstream = web.Application()
    seen = []

    async def chat(request):
        seen.append((request.headers["Authorization"], await request.json()))
        return web.Response(
            text='data: {"choices":[{"delta":{"content":"北岸"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
            content_type="text/event-stream",
        )

    upstream.router.add_post("/chat", chat)
    monkeypatch.setenv("CHAT_TOKEN", "provider-secret")
    monkeypatch.setenv("STAR_GATEWAY_TOKEN", "caller")
    async with listen(upstream, 0) as endpoint, ClientSession() as http:
        routes = [
            Published(name="example", provider="echo"),
            Published(
                name="ask",
                provider="chat",
                target="remote",
                endpoint=f"http://127.0.0.1:{endpoint}/chat",
                token_env="CHAT_TOKEN",
            ),
        ]
        settings = Settings(http=0, model=routes, default_model="example")
        async with serve(settings, tmp_path) as ports:
            base = f"http://127.0.0.1:{ports['http']}"
            async with http.post(
                base + "/v1/responses", json={"input": "岛在哪", "model": "ask"}, headers=AUTH
            ) as result:
                payload = await result.json()
                assert payload["model"] == "ask"
                assert payload["output"][0]["content"][0]["text"] == "北岸"
            assert len(seen) == 1
            token, body = seen[0]
            assert token == "Bearer provider-secret" and body["model"] == "remote"
            assert body["messages"] == [{"role": "user", "content": "岛在哪"}]
        monkeypatch.setenv("STAR_GATEWAY_TOKEN", "provider-secret")
        with pytest.raises(ValueError, match="independent"):
            async with serve(settings, tmp_path):
                pytest.fail("duplicate token")


@pytest.mark.parametrize(
    "endpoint",
    ["http://api.example.invalid", "https://test@host/path", "file:///users", "https://a/?key=x"],
)
def test_invalid_remote_endpoints(endpoint):
    with pytest.raises(ValueError):
        Published(
            name="bad", provider="gemini", endpoint=endpoint, target="test", token_env="TOKEN"
        )
