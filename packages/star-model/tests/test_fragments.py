"""Exercise independently interleaved provider frames, not the Star Gateway encoder."""

import json
from contextlib import asynccontextmanager

import pytest
from aiohttp import ClientSession, web
from aiohttp.test_utils import TestServer
from star_model import (
    AnthropicMessages,
    Call,
    ChatCompletions,
    Function,
    Message,
    Model,
    ModelError,
    OpenAIResponses,
    Request,
    openai,
)

ASK = Request(
    messages=(Message(role="user", content="compare"),),
    tools=(Function(name="measure", parameters={"type": "object"}),),
)
CALLS = (
    Call(id="a", name="measure", arguments={"id": 1}),
    Call(id="b", name="measure", arguments={"id": 2}),
)


@asynccontextmanager
async def host(events, adapter, monkeypatch):
    async def reply(request):
        assert (await request.json())["tools"]
        lines = "".join(
            "data: " + (item if isinstance(item, str) else json.dumps(item)) + "\n\n"
            for item in events
        )
        return web.Response(text=lines, content_type="text/event-stream")

    app = web.Application()
    app.router.add_post("/{tail:.*}", reply)
    async with TestServer(app) as server, ClientSession() as session:
        endpoint = str(server.make_url("/"))
        if adapter == OpenAIResponses:
            monkeypatch.setattr(openai, "_BASE", endpoint.rstrip("/"))
            provider = adapter(session, "test")
        else:
            provider = adapter(session, endpoint, "example", "test")
        yield Model(provider)


def chat():
    def chunk(parts, finish=None):
        return dict(choices=[dict(index=0, delta=dict(tool_calls=parts), finish_reason=finish)])

    return [
        chunk(
            [
                dict(
                    index=index,
                    id=key,
                    type="function",
                    function=dict(name="measure", arguments='{"id":'),
                )
                for index, key in enumerate("ab")
            ]
        ),
        chunk([dict(index=1, function=dict(arguments="2}"))]),
        chunk([dict(index=0, function=dict(arguments="1}"))]),
        chunk([], "tool_calls"),
        "[DONE]",
    ]


def messages():
    return [
        dict(type="message_start", message={}),
        *[
            dict(
                type="content_block_start",
                index=i,
                content_block={"type": "tool_use", "id": k, "name": "measure", "input": {}},
            )
            for i, k in enumerate("ab")
        ],
        *[
            dict(
                type="content_block_delta",
                index=i,
                delta={"type": "input_json_delta", "partial_json": part},
            )
            for i, part in [(1, '{"id":'), (0, '{"id":'), (0, "1}"), (1, "2}")]
        ],
        *[dict(type="content_block_stop", index=i) for i in (0, 1)],
        dict(type="message_delta", delta={"stop_reason": "tool_use"}),
        dict(type="message_stop"),
    ]


def responses():
    opening = [
        dict(type="function_call", id="fc_" + k, call_id=k, name="measure", arguments="")
        for k in "ab"
    ]
    final = [dict(item, arguments=json.dumps({"id": i + 1})) for i, item in enumerate(opening)]
    return [
        *[
            dict(type="response.output_item.added", output_index=i, item=m)
            for i, m in enumerate(opening)
        ],
        *[
            dict(
                type="response.function_call_arguments.delta",
                output_index=i,
                item_id=final[i]["id"],
                delta=final[i]["arguments"],
            )
            for i in (1, 0)
        ],
        *[
            dict(
                type="response.function_call_arguments.done",
                output_index=i,
                item_id=m["id"],
                arguments=m["arguments"],
            )
            for i, m in enumerate(final)
        ],
        dict(type="response.completed", response=dict(status="completed", output=final)),
    ]


@pytest.mark.parametrize(
    ("adapter", "frames"),
    [(ChatCompletions, chat), (OpenAIResponses, responses), (AnthropicMessages, messages)],
)
async def test_per_response_fragment_assembly(adapter, frames, monkeypatch):
    async with host(frames(), adapter, monkeypatch) as model:
        assert (await model.complete(ASK)).calls == CALLS
    async with host(frames()[:-1], adapter, monkeypatch) as model:
        with pytest.raises(ModelError):
            await model.complete(ASK)


async def test_complete_cannot_change_streamed_arguments(monkeypatch):
    data = responses()
    data[-1]["response"]["output"][0]["arguments"] = '{"id":true}'
    async with host(data, OpenAIResponses, monkeypatch) as model:
        with pytest.raises(ModelError, match="mismatched_function_item"):
            await model.complete(ASK)


@pytest.mark.parametrize("phase", ["item", "terminal"])
async def test_calls_allow_json_reserialization_but_require_identical_values(monkeypatch, phase):
    data = responses()
    original = '{"id":1,"extra":{"south":true,"north":0}}'
    equivalent = '{"extra": {"north": 0, "south": true}, "id": 1}'
    data[3]["delta"] = original
    data[4]["arguments"] = equivalent if phase == "item" else original
    data[-1]["response"]["output"][0]["arguments"] = equivalent
    async with host(data, OpenAIResponses, monkeypatch) as model:
        first, _ = (await model.complete(ASK)).calls
        assert first.arguments == json.loads(original)
    # Python equality would also accept True == 1. The wire contract must not.
    frame = data[4] if phase == "item" else data[-1]["response"]["output"][0]
    frame["arguments"] = equivalent.replace("true", "1")
    async with host(data, OpenAIResponses, monkeypatch) as model:
        with pytest.raises(ModelError, match="mismatched_"):
            await model.complete(ASK)
