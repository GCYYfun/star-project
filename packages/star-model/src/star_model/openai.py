"""OpenAI Responses and Decisions adapters. Credentials are injected by the host."""

from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from typing import ClassVar

from aiohttp import ClientSession

from . import wire
from .core import Chunk, Request
from .decisions import Choice, ChoiceRequest
from .fragments import Fragments
from .functions import Call, decode
from .runtime import ModelError, Usage
from .transport import data_lines, post, read_body

_BASE = "https://api.openai.com/v1"


@dataclass(frozen=True)
class _OpenAI:
    session: ClientSession
    api_key: str = field(repr=False)

    def __post_init__(self):
        if not self.api_key.strip() or any(c.isspace() for c in self.api_key):
            raise ValueError("OPENAI_API_KEY is missing or malformed")

    def _post(self, path: str, body: dict):
        return post(
            self.session,
            f"{_BASE}/{path}",
            {"Authorization": f"Bearer {self.api_key}"},
            body,
            seconds=45,
        )


@dataclass(frozen=True)
class OpenAIDecisions(_OpenAI):
    model: ClassVar[str] = "gpt-6-luna"

    async def decide(self, request: ChoiceRequest) -> Choice:
        choices = [{"value": value, "description": desc} for value, desc in request.choices.items()]
        body = {
            "model": self.model,
            "input": request.text,
            "questions": [
                {
                    "type": "choice",
                    "name": "route",
                    "instructions": request.instructions,
                    "choices": choices,
                }
            ],
        }
        async with self._post("decisions", body) as response:
            result = await read_body(response)
            [answer] = result["answers"]
            if answer.get("type") == "refusal":
                raise ModelError("model_refusal")
            if answer["type"] != "choice" or answer["name"] != "route":
                raise ModelError("invalid_decision")
            return Choice(
                value=answer["choice"],
                confidence=answer["confidence"],
                usage=Usage.reported(result.get("usage")),
            )


@dataclass(frozen=True)
class OpenAIResponses(_OpenAI):
    default_model: str = "gpt-6.2-sol"

    def stream(self, request: Request) -> AsyncIterator[Chunk]:
        body = _body(request, self.default_model)
        if body["model"] == "gpt-6.2-sol":
            body["reasoning"] = {"effort": "low"}
        return _stream(self._post("responses", body))


@dataclass(frozen=True)
class ResponsesAPI:
    """A configured Responses-compatible endpoint with a separate deployment credential."""

    session: ClientSession
    endpoint: str
    default_model: str
    token: str = field(repr=False, default="")

    def stream(self, request: Request) -> AsyncIterator[Chunk]:
        headers = {"Authorization": f"Bearer {self.token}"} if self.token else {}
        body = _body(request, self.default_model)
        return _stream(post(self.session, self.endpoint, headers, body))


def _body(request, default_model):
    body = {
        "model": default_model if request.model == "default" else request.model,
        "input": list(wire.response_inputs(request.messages)),
        **wire.openai_options(request),
        "stream": True,
        "store": False,
    }
    if request.max_tokens is not None:
        body["max_output_tokens"] = request.max_tokens
    return body


async def _stream(connection) -> AsyncIterator[Chunk]:
    async with connection as response:
        emitted = False
        functions = Fragments()
        async for data in data_lines(response):
            if data == b"[DONE]":
                break
            event = wire.loads(data)
            kind = event["type"]
            if kind == "response.output_text.delta":
                value = event["delta"]
                if not isinstance(value, str):
                    raise ModelError("invalid_upstream_text")
                if value:
                    emitted = True
                    yield Chunk(value)
            elif kind == "response.output_item.added" and event["item"]["type"] == "function_call":
                item = event["item"]
                index = event["output_index"]
                functions.start(index, item["call_id"], item["name"], item_id=item["id"])
                if raw := item.get("arguments"):
                    functions.add(index, raw, item_id=item["id"])
            elif kind == "response.function_call_arguments.delta":
                functions.add(event["output_index"], event["delta"], item_id=event["item_id"])
            elif kind == "response.function_call_arguments.done":
                functions.end(
                    event["output_index"],
                    item_id=event["item_id"],
                    arguments=event["arguments"],
                )
            elif kind in {"error", "response.failed", "response.incomplete"}:
                raise ModelError("upstream_stream_error")
            elif kind in {"response.refusal.delta", "response.refusal.done"}:
                raise ModelError("model_refusal")
            elif kind == "response.completed":
                result = event["response"]
                if result.get("status") != "completed":
                    raise ModelError("incomplete_stream")
                calls = _completed(result, functions)
                if not (emitted or calls):
                    raise ModelError("incomplete_stream")
                usage = Usage.reported(result.get("usage"))
                if calls or usage:
                    yield Chunk(usage=usage, calls=calls)
                return
        raise ModelError("incomplete_stream")


def _completed(response: dict, parts: Fragments) -> tuple[Call, ...]:
    """Only the completed response is authoritative. Verify any streamed arguments."""
    final = []
    for index, item in enumerate(response.get("output", ())):
        if item["type"] in ("message", "reasoning"):
            continue
        if item["type"] != "function_call" or item.get("status", "completed") != "completed":
            raise ModelError("unsupported_upstream_output")
        call = Call(id=item["call_id"], name=item["name"], arguments=decode(item["arguments"]))
        if parts:
            parts.confirm(index, item["id"], call)
        final.append(call)
    if parts and len(parts) != len(final):
        raise ModelError("incomplete_function")
    return tuple(final)
