"""Chat Completions. Each response assembles its own parallel call indices."""

from collections.abc import AsyncIterator
from dataclasses import dataclass, field

from aiohttp import ClientSession

from . import wire
from .core import Chunk, Request
from .fragments import Fragments
from .runtime import ModelError, Usage
from .transport import data_lines, post, read_body


class _Response:
    def __init__(self, request: Request):
        self.allowed = bool(request.tools)
        self.calls = Fragments()
        self.emitted = False
        self.terminal = None

    def accept(self, result: dict, *, streaming: bool) -> Chunk:
        if "error" in result:
            raise ModelError("upstream_stream_error" if streaming else "upstream_error")
        usage = Usage.reported(
            result.get("usage"), inputs="prompt_tokens", outputs="completion_tokens"
        )
        if streaming and not result["choices"] and "usage" in result:
            return Chunk(usage=usage)
        [choice] = result["choices"]
        if self.terminal or choice.get("index", 0) != 0:
            raise ModelError("unsupported_upstream_output")
        self.terminal = choice.get("finish_reason")
        if self.terminal not in (None, "stop", "tool_calls"):
            raise ModelError("incomplete_stream")
        message = choice["delta" if streaming else "message"]
        if message.get("role", "assistant") != "assistant" or message.get("function_call"):
            raise ModelError("unsupported_upstream_output")
        if message.get("refusal"):
            raise ModelError("model_refusal")
        for i, item in enumerate(message.get("tool_calls") or []):
            if not self.allowed or item.get("type", "function") != "function":
                raise ModelError("unsupported_upstream_output")
            index = item["index"] if streaming else i
            function = item["function"]
            if index not in self.calls:
                self.calls.start(index, item["id"], function["name"])
            self.calls.add(
                index, function.get("arguments", ""), key=item.get("id"), name=function.get("name")
            )
        text = message.get("content")
        if text is None and (streaming or self.calls):
            text = ""
        if not isinstance(text, str) or not streaming and not text and not self.calls:
            raise ModelError("invalid_upstream_text")
        self.emitted |= bool(text)
        return Chunk(text, usage)

    def finish(self):
        if self.terminal == "tool_calls":
            return self.calls.finish_sequence()
        if self.calls or not self.emitted:
            raise ModelError("incomplete_stream")
        return ()


@dataclass(frozen=True)
class ChatCompletions:
    session: ClientSession
    endpoint: str
    default_model: str
    token: str = field(repr=False, default="")
    streaming: bool = True
    request_usage: bool = False

    async def stream(self, request: Request) -> AsyncIterator[Chunk]:
        body = {
            "model": self.default_model if request.model == "default" else request.model,
            "messages": list(wire.chat_messages(request.messages)),
            "stream": self.streaming,
            **wire.openai_options(request, chat=True),
        }
        if request.max_tokens is not None:
            body["max_tokens"] = request.max_tokens
        if self.streaming and self.request_usage:
            body["stream_options"] = {"include_usage": True}
        headers = {"Authorization": f"Bearer {self.token}"} if self.token else {}
        current = _Response(request)
        async with post(self.session, self.endpoint, headers, body, seconds=90) as response:
            if not self.streaming:
                item = current.accept(await read_body(response), streaming=False)
                yield Chunk(item.text, item.usage, current.finish())
                return
            async for data in data_lines(response):
                if data == b"[DONE]":
                    if completed := current.finish():
                        yield Chunk(calls=completed)
                    return
                chunk = current.accept(wire.loads(data), streaming=True)
                if chunk.text or chunk.usage:
                    yield chunk
            raise ModelError("incomplete_stream")
