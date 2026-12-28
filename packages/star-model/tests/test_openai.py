"""Run against a private loopback server. Never use the developer's API key."""

import json
from contextlib import asynccontextmanager

import pytest
from aiohttp import ClientSession, web
from aiohttp.test_utils import TestServer
from star_model import ChoiceRequest, Model, ModelError, OpenAIDecisions, OpenAIResponses, Request

QUESTION = ChoiceRequest(
    text="查渡船", instructions="判断意图", choices={"locate": "查询", "answer": "闲聊"}
)


@asynccontextmanager
async def upstream(monkeypatch, response):
    calls = []

    async def handle(request):
        calls.append((request.path, await request.json()))
        return response

    app = web.Application()
    app.router.add_post("/v1/{endpoint}", handle)
    async with TestServer(app) as server, ClientSession() as session:
        monkeypatch.setattr("star_model.openai._BASE", str(server.make_url("/v1")))
        model = Model(OpenAIResponses(session, "dummy"), OpenAIDecisions(session, "dummy"))
        yield model, calls


def sse(*events):
    return web.Response(
        text="".join(f"data: {json.dumps(event)}\n\n" for event in events),
        content_type="text/event-stream",
    )


async def test_sol_text_stream_defaults(monkeypatch):
    response = sse(
        {"type": "response.created"},
        {"type": "response.output_text.delta", "delta": "星"},
        {"type": "response.output_text.delta", "delta": "港"},
        {"type": "response.completed", "response": {"model": "gpt-6.2-sol", "status": "completed"}},
    )
    async with upstream(monkeypatch, response) as (model, calls):
        parts = [chunk async for chunk in model.stream(Request.prompt("hello"))]
        assert parts == ["星", "港"]
        [(path, body)] = calls
        assert path == "/v1/responses" and body["model"] == "gpt-6.2-sol"
        assert body["input"] == [{"role": "user", "content": "hello"}]
        assert body["stream"] and not body["store"]
        assert "dummy" not in repr(model)


@pytest.mark.parametrize(
    "end",
    [
        "response.failed",
        "response.incomplete",
        "response.refusal.done",
        "error",
        "response.created",
    ],
)
async def test_partial_stream_never_counts_as_success(monkeypatch, end):
    async with upstream(
        monkeypatch, sse({"type": "response.output_text.delta", "delta": "partial"}, {"type": end})
    ) as (model, _):
        with pytest.raises(ModelError):
            await model.generate(Request.prompt("message"))


async def test_choice_uses_its_own_endpoint(monkeypatch):
    response = web.json_response(
        {
            "model": "gpt-6-luna",
            "answers": [
                {"type": "choice", "name": "route", "choice": "locate", "confidence": 0.97}
            ],
        }
    )
    async with upstream(monkeypatch, response) as (model, calls):
        selected = await model.decide(QUESTION)
        assert selected.value == "locate" and selected.confidence == 0.97
        [(path, body)] = calls
        assert path == "/v1/decisions" and body["model"] == "gpt-6-luna"
        assert body["input"] == QUESTION.text
        assert body["questions"][0]["type"] == "choice"
        assert {v["value"] for v in body["questions"][0]["choices"]} == set(QUESTION.choices)


@pytest.mark.parametrize(
    "answer",
    [
        {"type": "refusal", "name": "route"},
        {"type": "choice", "name": "route", "choice": "unknown", "confidence": 1.0},
        {"type": "choice", "name": "route", "choice": "answer", "confidence": 1.1},
        {"type": "choice", "name": "wrong", "choice": "answer", "confidence": 1.0},
    ],
)
async def test_refusal_or_malformed_decision_is_never_actionable(monkeypatch, answer):
    async with upstream(monkeypatch, web.json_response({"answers": [answer]})) as (model, calls):
        with pytest.raises(ModelError):
            await model.decide(QUESTION)
        assert len(calls) == 1


async def test_api_failure_does_not_leak_upstream_body(monkeypatch):
    async with upstream(monkeypatch, web.Response(status=429, text="private upstream error")) as (
        model,
        _,
    ):
        with pytest.raises(ModelError, match="^upstream_http_429$"):
            await model.decide(QUESTION)
