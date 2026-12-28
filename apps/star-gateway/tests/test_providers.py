"""An SDK client actually consumes each HTTP contract via a loopback gateway."""

import asyncio

import pytest
from aiohttp import ClientSession
from aiohttp.test_utils import TestServer
from star_gateway import model_app
from star_model import (
    AnthropicMessages,
    ChatCompletions,
    Choice,
    ChoiceRequest,
    Chunk,
    GeminiContent,
    Model,
    OpenAIResponses,
    Request,
    StarDecisions,
    StarLanguage,
    Usage,
)


class Metered:
    async def stream(self, request):
        assert request.messages[-1].content == "航线"
        yield "北"
        yield Chunk(text="岸", usage=Usage(input_tokens=3, output_tokens=2, total_tokens=5))


class Selector:
    async def decide(self, request):
        return Choice(value="north", confidence=0.95)


@pytest.mark.parametrize(
    ("adapter", "path"),
    [
        (StarLanguage, "/star/v1/generate"),
        (AnthropicMessages, "/v1/messages"),
        (GeminiContent, "/v1beta/models"),
        (ChatCompletions, "/v1/chat/completions"),
        (OpenAIResponses, "/v1"),
    ],
)
async def test_metered_round_trip(monkeypatch, adapter, path):
    async with (
        TestServer(model_app(Model(Metered()), token="local")) as gateway,
        ClientSession() as session,
    ):
        url = str(gateway.make_url(path))
        if adapter == OpenAIResponses:
            monkeypatch.setattr("star_model.openai._BASE", url)
            provider = adapter(session, "local", "demo")
        elif adapter == ChatCompletions:
            provider = adapter(session, url, "demo", "local", request_usage=True)
        else:
            provider = adapter(session, url, "demo", "local")
        answer = await Model(provider).complete(Request.prompt("航线"))
        assert answer.text == "北岸"
        assert answer.usage.input_tokens == 3 and answer.usage.output_tokens == 2


async def test_decision_uses_its_own_http_contract():
    async with (
        TestServer(model_app(Model(Metered(), Selector()), token="local")) as gateway,
        ClientSession() as session,
    ):
        endpoint = str(gateway.make_url("/star/v1/decide"))
        svc = Model(Metered(), StarDecisions(session, endpoint, "local"))
        request = ChoiceRequest(
            text="tide", instructions="route", choices={"north": "A", "south": "B"}
        )
        assert (await svc.decide(request)).value == "north"
        async with session.post(endpoint, json=request.model_dump()) as denied:
            assert denied.status == 401


async def test_capacity_and_recovery():
    entered = asyncio.Event()
    release = asyncio.Event()

    class Slow:
        async def stream(self, request):
            entered.set()
            await release.wait()
            yield "ok"

    async with (
        TestServer(model_app(Model(Slow()), token="local", concurrency=1)) as gateway,
        ClientSession() as session,
    ):
        endpoint = str(gateway.make_url("/star/v1/generate"))

        async def call():
            async with session.post(
                endpoint,
                headers={"Authorization": "Bearer local"},
                json=Request.prompt("a").model_dump(mode="json"),
            ) as response:
                return response.status

        busy = asyncio.create_task(call())
        await entered.wait()
        try:
            assert await call() == 429
        finally:
            release.set()
            assert await busy == 200
        assert await call() == 200
