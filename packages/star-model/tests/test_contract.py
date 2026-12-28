"""No vendor base class, implicit global registry or second generation for usage."""

import asyncio
from contextlib import aclosing

import pytest
from star_model import (
    Choice,
    ChoiceRequest,
    Chunk,
    DecisionModel,
    Model,
    ModelError,
    Registry,
    Request,
    Usage,
)


class Custom:
    def __init__(self):
        self.requests = []
        self.closed = False

    async def stream(self, request):
        self.requests.append(request)
        try:
            yield "a"
            yield Chunk(text="b", usage=Usage(input_tokens=3, output_tokens=0))
        finally:
            self.closed = True


class Select:
    async def decide(self, request):
        return Choice(value="a", confidence=0.9)


async def test_plugin_assembly_reports_metadata_without_content():
    upstream = Custom()
    providers = Registry()
    providers.language("test", upstream)
    providers.decision("test", Select())
    reports = []
    model = providers.bind("test", decision="test", observe=reports.append)
    prompt = Request.prompt("private prompt")
    answer = await model.complete(prompt)
    assert answer.text == "ab" and answer.usage == Usage(input_tokens=3, output_tokens=0)
    assert upstream.requests == [prompt] and upstream.closed
    choice = await model.decide(
        ChoiceRequest(text="secret", instructions="select", choices={"a": "one", "b": "two"})
    )
    assert choice.value == "a"
    assert [(t.provider, t.domain, t.status) for t in reports] == [
        ("test", "language", "completed"),
        ("test", "decision", "completed"),
    ]
    assert "private prompt" not in str(reports) and "secret" not in str(reports)
    assert reports[0].usage == answer.usage


async def test_cancel_stream_closes_source_and_reports_interruption():
    events = []
    upstream = Custom()
    model = Model(upstream, observe=events.append)
    async with aclosing(model.stream(Request.prompt("hello"))) as parts:
        assert await anext(parts) == "a"
    assert upstream.closed and events[-1].status == "cancelled"


@pytest.mark.parametrize("value", [-1, "private payload", True], ids=["negative", "text", "bool"])
async def test_recheck_language_usage_before_publishing_chunk(value):
    previous = Usage(input_tokens=0)

    class Adapter:
        closed = False

        async def stream(self, request):
            try:
                yield Chunk("first", usage=previous)
                invalid = previous.model_copy(update={"output_tokens": value})
                yield Chunk("invalid", usage=invalid)
            finally:
                self.closed = True

    upstream = Adapter()
    reports = []
    published = []
    model = Model(upstream, observe=reports.append)
    with pytest.raises(ModelError, match="^invalid_usage$"):
        async for chunk in model.chunks(Request.prompt("hello")):
            published.append(chunk)
    assert upstream.closed and published == [Chunk("first", usage=previous)]
    assert [(report.status, report.usage) for report in reports] == [("failed", previous)]
    assert "private payload" not in repr(reports)


async def test_provider_cannot_expand_candidate_set():
    engine = DecisionModel(Select())
    with pytest.raises(ModelError, match="invalid_choice"):
        await engine.decide(
            ChoiceRequest(text="choose", instructions="pick one", choices={"b": "1", "c": "2"})
        )


@pytest.mark.parametrize(
    "update",
    [
        {"confidence": float("nan")},
        {"confidence": 1.01},
        {"confidence": -0.01},
        {"value": ["a"]},
        {"usage": Usage(input_tokens=1).model_copy(update={"input_tokens": -1})},
    ],
    ids=["nonfinite", "above", "below", "wrong-type", "invalid-usage"],
)
async def test_recheck_provider_choice_before_reporting_success(update):
    class Adapter:
        async def decide(self, request):
            # Pydantic copy updates are trusted by the constructor, even on frozen models.
            return Choice(value="a", confidence=0.9).model_copy(update=update)

    reports = []
    engine = DecisionModel(Adapter(), observe=reports.append)
    with pytest.raises(ModelError, match="^invalid_choice$"):
        await engine.decide(
            ChoiceRequest(text="choose", instructions="pick one", choices={"a": "1", "b": "2"})
        )
    assert [(report.status, report.usage) for report in reports] == [("failed", None)]


async def test_failures_are_not_clean_terminators():
    class Broken:
        async def stream(self, request):
            yield "partial"
            raise OSError("private prompt")

    summary = []
    with pytest.raises(ModelError, match="^provider_error$"):
        await Model(Broken(), observe=summary.append).generate(Request.prompt("secret"))
    assert summary[-1].status == "failed"
    assert "private prompt" not in repr(summary)


async def test_cancellation_is_not_swallowed_by_a_provider_wrapper():
    block = asyncio.Event()

    class Paused:
        async def stream(self, request):
            block.set()
            await asyncio.Event().wait()
            yield "never"

    task = asyncio.create_task(Model(Paused()).generate(Request.prompt("go")))
    await block.wait()
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task


def test_duplicate_registration_and_missing_domains_are_explicit():
    registry = Registry()
    registry.language("a", Custom())
    with pytest.raises(ValueError):
        registry.language("a", Custom())
    with pytest.raises(LookupError):
        registry.bind("missing")
    with pytest.raises(LookupError):
        registry.bind("a", decision="a")
