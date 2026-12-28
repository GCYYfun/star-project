"""Text and function support for Anthropic, Gemini and Star HTTP bindings. No implicit provider selection."""

import re
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from urllib.parse import urlsplit
from uuid import uuid4

from aiohttp import ClientSession

from . import wire
from .core import Chunk, Model, Request
from .decisions import Choice, ChoiceRequest
from .fragments import Fragments
from .functions import Call, encode
from .runtime import ModelError, Observer, Usage
from .transport import data_lines, post, read_body


@dataclass(frozen=True)
class _LanguageHTTP:
    session: ClientSession
    endpoint: str
    default_model: str
    token: str = field(repr=False)

    def _model(self, request: Request):
        return self.default_model if request.model == "default" else request.model


def _split(request):
    messages = list(request.messages)
    system = []
    while messages and messages[0].role == "system":
        system.append(messages.pop(0).content)
    if not messages or any(m.role == "system" for m in messages):
        raise ModelError("unsupported_system_position")
    return messages, "\n".join(system)


class AnthropicMessages(_LanguageHTTP):
    async def stream(self, request: Request) -> AsyncIterator[Chunk]:
        messages, system = _split(request)
        body = {
            "model": self._model(request),
            "stream": True,
            "max_tokens": request.max_tokens or 1024,
            "messages": list(wire.anthropic_messages(messages)),
            **wire.anthropic_options(request),
        }
        if system:
            body["system"] = system
        headers = {"x-api-key": self.token, "anthropic-version": "2023-06-01"}
        async with post(self.session, self.endpoint, headers, body) as response:
            usage = {}
            finished = None
            calls = Fragments()
            blocks = {}
            async for raw in data_lines(response):
                event = wire.loads(raw)
                match event["type"]:
                    case "message_start":
                        usage.update(event["message"].get("usage") or {})
                        if opening := Usage.reported(usage):
                            yield Chunk(usage=opening)
                    case "content_block_start":
                        index, block = event["index"], event["content_block"]
                        if index in blocks:
                            raise ModelError("duplicate_content_block")
                        blocks[index] = block["type"]
                        if block["type"] == "tool_use":
                            calls.start(index, block["id"], block["name"])
                            if block.get("input"):
                                calls.add(index, encode(block["input"]))
                        elif block["type"] == "text":
                            if block.get("text"):
                                yield Chunk(block["text"])
                        else:
                            raise ModelError("unsupported_upstream_output")
                    case "content_block_delta":
                        delta, index = event["delta"], event["index"]
                        if blocks.get(index) == "tool_use" and delta["type"] == "input_json_delta":
                            calls.add(index, delta["partial_json"])
                        elif blocks.get(index) == "text" and delta["type"] == "text_delta":
                            yield Chunk(delta["text"])
                        else:
                            raise ModelError("unsupported_upstream_output")
                    case "content_block_stop":
                        index = event["index"]
                        if blocks.pop(index) == "tool_use":
                            calls.end(index, empty="{}")
                    case "message_delta":
                        usage.update(event.get("usage") or {})
                        reason = event["delta"].get("stop_reason")
                        if reason:
                            finished = reason
                    case "message_stop":
                        expected = ("tool_use",) if calls else ("end_turn", "stop_sequence")
                        if blocks or finished not in expected:
                            raise ModelError("incomplete_stream")
                        used = Usage.reported(usage)
                        if calls or used:
                            yield Chunk(usage=used, calls=calls.results())
                        return
                    case "error":
                        raise ModelError("upstream_stream_error")
            raise ModelError("incomplete_stream")


class GeminiContent(_LanguageHTTP):
    """Endpoint is the collection URL, e.g. .../v1beta/models."""

    async def stream(self, request: Request) -> AsyncIterator[Chunk]:
        messages, system = _split(request)
        body = {"contents": list(wire.gemini_contents(messages)), **wire.gemini_options(request)}
        if system:
            body["systemInstruction"] = {"parts": [{"text": system}]}
        if request.max_tokens:
            body["generationConfig"] = {"maxOutputTokens": request.max_tokens}
        model = self._model(request)
        if not re.fullmatch(r"[A-Za-z0-9._-]+", model):
            raise ModelError("invalid_model_name")
        url = f"{self.endpoint.rstrip('/')}/{model}:streamGenerateContent?alt=sse"
        async with post(self.session, url, {"x-goog-api-key": self.token}, body) as response:
            async for raw in data_lines(response):
                event = wire.loads(raw)
                if "error" in event:
                    raise ModelError("upstream_stream_error")
                if event.get("promptFeedback", {}).get("blockReason"):
                    raise ModelError("model_refusal")
                [candidate] = event["candidates"]
                for part in candidate.get("content", {}).get("parts", []):
                    if part.get("thought"):
                        raise ModelError("unsupported_upstream_output")
                    if "text" in part and "functionCall" not in part:
                        yield Chunk(part["text"])
                    elif "functionCall" in part and "text" not in part:
                        fn = part["functionCall"]
                        if set(fn) - {"name", "id", "args"}:
                            raise ModelError("unsupported_upstream_output")
                        call = Call(
                            id=fn.get("id", f"call_{uuid4().hex}"),
                            name=fn["name"],
                            arguments=fn.get("args", {}),
                            signature=part.get("thoughtSignature"),
                        )
                        yield Chunk(calls=(call,))
                    else:
                        raise ModelError("unsupported_upstream_output")
                used = Usage.reported(
                    event.get("usageMetadata"),
                    inputs="promptTokenCount",
                    outputs="candidatesTokenCount",
                    total="totalTokenCount",
                )
                if used:
                    yield Chunk(usage=used)
                if reason := candidate.get("finishReason"):
                    if reason != "STOP":
                        raise ModelError("incomplete_stream")
                    return
            raise ModelError("incomplete_stream")


class StarLanguage(_LanguageHTTP):
    async def stream(self, request: Request) -> AsyncIterator[Chunk]:
        body = {
            **request.model_dump(exclude_none=True),
            "model": self._model(request),
            "stream": True,
        }
        headers = {"Authorization": f"Bearer {self.token}"}
        async with post(self.session, self.endpoint, headers, body) as response:
            async for raw in data_lines(response):
                if raw == b"[DONE]":
                    return
                event = wire.loads(raw)
                if "error" in event:
                    raise ModelError("upstream_stream_error")
                calls = tuple(Call.model_validate(item) for item in event.get("calls", ()))
                yield Chunk(event.get("delta", ""), Usage.reported(event.get("usage")), calls)
            raise ModelError("incomplete_stream")


@dataclass(frozen=True)
class StarDecisions:
    session: ClientSession
    endpoint: str
    token: str = field(repr=False)

    async def decide(self, request: ChoiceRequest) -> Choice:
        headers = {"Authorization": f"Bearer {self.token}"}
        async with post(self.session, self.endpoint, headers, request.model_dump()) as response:
            return Choice.model_validate(await read_body(response))


def star_api(
    session: ClientSession,
    base_url: str,
    *,
    token: str,
    model: str = "default",
    decisions: bool = False,
    observe: Observer | None = None,
) -> Model:
    """Bind the native Star API. Only generation selects a model alias per request."""
    url = urlsplit(base_url)
    local = url.hostname in {"127.0.0.1", "::1", "localhost"}
    if (
        not url.hostname
        or url.username is not None
        or url.query
        or url.fragment
        or (url.scheme != "https" and not (local and url.scheme == "http"))
    ):
        raise ValueError("Expected an HTTPS or loopback Star API base URL")
    if not token.strip() or not model.strip():
        raise ValueError("A model and a dedicated API credential are required")
    root = base_url.rstrip("/") + "/star/v1"
    return Model(
        StarLanguage(session, root + "/generate", model, token),
        StarDecisions(session, root + "/decide", token) if decisions else None,
        name=model,
        observe=observe,
    )
