"""One consumption path for direct text, streaming text and metered completions."""

from collections.abc import AsyncIterator
from contextlib import aclosing
from dataclasses import dataclass
from typing import Literal, Protocol, Self

from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

from .decisions import Choice, ChoiceRequest, DecisionModel, DecisionProvider
from .functions import (
    MAX_CALLS,
    AssistantCalls,
    Call,
    Function,
    NamedTool,
    ToolChoice,
    ToolResult,
    verify,
)
from .runtime import ModelError, Observer, Usage, measure


class Message(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)
    role: Literal["system", "user", "assistant"]
    content: str = Field(min_length=1)


class Request(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    messages: tuple[Message | AssistantCalls | ToolResult, ...] = Field(min_length=1)
    model: str = Field(default="default", min_length=1)
    max_tokens: int | None = Field(default=None, gt=0, strict=True)

    tools: tuple[Function, ...] = Field(default=(), max_length=128)
    tool_choice: ToolChoice = "auto"

    @model_validator(mode="after")
    def validate_sequence(self) -> Self:
        names = {tool.name for tool in self.tools}
        if len(names) != len(self.tools):
            raise ValueError("duplicate function definition")
        if isinstance(self.tool_choice, NamedTool) and self.tool_choice.name not in names:
            raise ValueError("undeclared function")
        if not names and self.tool_choice == "required":
            raise ValueError("a required function must be declared")
        prior = set()
        pending = set()
        for message in self.messages:
            if isinstance(message, ToolResult):
                if message.call_id not in pending:
                    raise ValueError("unmatched tool result")
                pending.remove(message.call_id)
            elif pending:
                raise ValueError("answer all outstanding calls before continuing")
            elif isinstance(message, AssistantCalls):
                for call in message.calls:
                    if call.id in prior:
                        raise ValueError("duplicate call id")
                    prior.add(call.id)
                    pending.add(call.id)
        if pending:
            raise ValueError("missing tool result")
        return self

    @classmethod
    def prompt(cls, text: str, *, model: str = "default") -> Self:
        return cls(messages=(Message(role="user", content=text),), model=model)


@dataclass(frozen=True, slots=True)
class Chunk:
    """Text is incremental. Usage, when present, is a cumulative snapshot."""

    text: str = ""
    usage: Usage | None = None
    calls: tuple[Call, ...] = ()


@dataclass(frozen=True, slots=True)
class Completion:
    text: str
    usage: Usage | None
    calls: tuple[Call, ...] = ()

    @property
    def message(self) -> Message | AssistantCalls:
        if self.calls:
            return AssistantCalls(content=self.text or None, calls=self.calls)
        return Message(role="assistant", content=self.text)


class Provider(Protocol):
    def stream(self, request: Request) -> AsyncIterator[str | Chunk]: ...


@dataclass(frozen=True)
class Model:
    provider: Provider
    decisions: DecisionProvider | None = None
    name: str | None = None
    decision_name: str | None = None
    observe: Observer | None = None

    @property
    def decision_model(self) -> DecisionModel:
        if self.decisions is None:
            raise ModelError("decision_provider_unavailable")
        return DecisionModel(self.decisions, self.decision_name, self.observe)

    async def decide(self, request: ChoiceRequest) -> Choice:
        return await self.decision_model.decide(request)

    async def chunks(self, request: Request) -> AsyncIterator[Chunk]:
        with measure(
            "language", self.name or type(self.provider).__name__, self.observe
        ) as attempt:
            # A provider never receives the contract snapshot used for verification.
            expected = request.model_copy(deep=True)
            source = self.provider.stream(request.model_copy(deep=True))
            used = {m.call_id for m in expected.messages if isinstance(m, ToolResult)}
            calls: list[Call] = []
            emitted = False
            try:
                async for item in source:
                    chunk = Chunk(text=item) if isinstance(item, str) else item
                    if not isinstance(chunk, Chunk) or not isinstance(chunk.text, str):
                        raise ModelError("invalid_upstream_text")
                    usage = None
                    if chunk.usage is not None:
                        if not isinstance(chunk.usage, Usage):
                            raise ModelError("invalid_usage")
                        # Keep the last valid snapshot if a later provider update is invalid.
                        try:
                            usage = Usage.model_validate(chunk.usage)
                        except ValidationError:
                            raise ModelError("invalid_usage") from None
                        attempt.usage = usage
                    for call in chunk.calls:
                        if not isinstance(call, Call) or len(calls) >= MAX_CALLS:
                            raise ModelError("invalid_function_call")
                        calls.append(Call.model_validate(call.model_dump()))
                    emitted |= bool(chunk.text)
                    if chunk.text or usage:
                        yield Chunk(chunk.text, usage)
            finally:
                if close := getattr(source, "aclose", None):
                    await close()
            # Even a complete-looking call cannot escape a truncated stream.
            verify(expected.tools, expected.tool_choice, calls, used)
            if calls:
                yield Chunk(calls=tuple(calls))
            elif not emitted:
                raise ModelError("empty_result")

    async def stream(self, request: Request) -> AsyncIterator[str]:
        if request.tools and request.tool_choice != "none":
            raise ModelError("use_chunks_for_functions")
        async with aclosing(self.chunks(request)) as chunks:
            async for chunk in chunks:
                if chunk.text:
                    yield chunk.text

    async def complete(self, request: Request) -> Completion:
        parts = []
        calls = ()
        usage = None
        async with aclosing(self.chunks(request)) as chunks:
            async for chunk in chunks:
                parts.append(chunk.text)
                if chunk.calls:
                    calls = chunk.calls
                if chunk.usage is not None:
                    usage = chunk.usage
        return Completion("".join(parts), usage, calls)

    async def generate(self, request: Request) -> str:
        if request.tools and request.tool_choice != "none":
            raise ModelError("use_complete_for_functions")
        return (await self.complete(request)).text


class Echo:
    """Offline adapter for tests and application development."""

    async def stream(self, request: Request) -> AsyncIterator[str]:
        yield request.messages[-1].content
