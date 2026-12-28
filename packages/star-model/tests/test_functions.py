"""Function output is data and is released only after terminal validation."""

import pytest
from pydantic import ValidationError
from star_model import (
    AssistantCalls,
    Call,
    Chunk,
    Function,
    Message,
    Model,
    ModelError,
    NamedTool,
    Request,
)
from star_model.functions import decode

QUERY = Message(role="user", content="Compare two stations.")
READ = Function(
    name="read",
    description="A water level",
    parameters={
        "type": "object",
        "properties": {"dock": {"type": "integer", "minimum": 1}},
        "required": ["dock"],
        "additionalProperties": False,
    },
)
ONE = Call(id="call_1", name="read", arguments={"dock": 1})
TWO = Call(id="call_2", name="read", arguments={"dock": 2})


class Stations:
    async def stream(self, query):
        yield Chunk(calls=(ONE,))
        yield "Two"
        yield Chunk(" readings", calls=(TWO,))


async def test_group_and_results_have_a_stable_correlation():
    query = Request(messages=(QUERY,), tools=(READ,), tool_choice=NamedTool(name="read"))
    model = Model(Stations())
    result = await model.complete(query)
    assert result.calls == (ONE, TWO)
    assert result.text == "Two readings"
    steps = [c async for c in model.chunks(query)]
    assert [c.text for c in steps] == ["Two", " readings", ""]
    assert steps[-1].calls == result.calls
    history = (QUERY, result.message, TWO.result("3"), ONE.result("7"))
    another = Request(messages=history)
    assert Request.model_validate_json(another.model_dump_json()) == another
    with pytest.raises(ModelError, match="duplicate_call_id"):
        await model.complete(Request(messages=history, tools=(READ,)))
    with pytest.raises(ModelError, match="use_complete"):
        await model.generate(query)
    with pytest.raises(ModelError, match="use_chunks"):
        await anext(model.stream(query))


async def test_service_cannot_self_authorize_new_arguments():
    class Rewriting:
        async def stream(self, query):
            query.tools[0].parameters.clear()
            query.tools[0].parameters.update(type="object")
            yield Chunk(calls=(Call(id="r", name="read", arguments={"password": "secret"}),))

    query = Request(messages=(QUERY,), tools=(READ,))
    with pytest.raises(ModelError, match="invalid_function_arguments") as failure:
        await Model(Rewriting()).complete(query)
    assert "secret" not in str(failure.value)
    assert READ.parameters["required"] == ["dock"]


async def test_partial_stream_cannot_expose_a_proposal():
    class Broken:
        async def stream(self, query):
            yield Chunk("checking", calls=(ONE,))
            raise ConnectionError()

    published = []
    with pytest.raises(ModelError):
        async for step in Model(Broken()).chunks(Request(messages=(QUERY,), tools=(READ,))):
            published.extend(step.calls)
    assert not published


@pytest.mark.parametrize(
    ("calls", "policy", "error"),
    [
        ((ONE, ONE), "auto", "duplicate_call_id"),
        ((ONE,), "none", "unexpected_function"),
        ((), "required", "missing_function_call"),
        ((Call(id="r", name="other", arguments={}),), "auto", "unexpected_function"),
        (
            (Call(id="r", name="read", arguments={"dock": True}),),
            "auto",
            "invalid_function_arguments",
        ),
    ],
)
async def test_group_integrity(calls, policy, error):
    class Candidate:
        async def stream(self, query):
            yield Chunk("answer", calls=calls)

    with pytest.raises(ModelError, match=error):
        await Model(Candidate()).complete(
            Request(messages=(QUERY,), tools=(READ,), tool_choice=policy)
        )


def test_history_preflight():
    group = AssistantCalls(calls=(ONE, TWO))
    for transcript in [
        (ONE.result("a"),),
        (group,),
        (group, QUERY),
        (group, ONE.result("a"), ONE.result("b")),
    ]:
        with pytest.raises(ValidationError):
            Request(messages=(QUERY, *transcript))
    for kwargs in [
        dict(tools=(READ, READ)),
        dict(tool_choice=NamedTool(name="absent")),
        dict(tool_choice="required"),
    ]:
        with pytest.raises(ValidationError):
            Request(messages=(QUERY,), **kwargs)
    for raw in ("[]", '{"abc":1,"abc":0}', '{"a":NaN}', '{"dock":"\\udc00"}'):
        with pytest.raises(ValueError):
            decode(raw)
