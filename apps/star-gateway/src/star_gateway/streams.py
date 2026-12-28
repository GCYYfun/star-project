"""SSE projections. A verified function batch follows any incremental text."""

import json
from itertools import count

from star_model import Call, wire

from .formats import Chat, Gemini, Messages, Native, Responses, accounting, error_body


def _data(body: dict) -> bytes:
    return f"data: {json.dumps(body, ensure_ascii=False)}\n\n".encode()


def _event(name: str, /, **fields) -> bytes:
    return f"event: {name}\n".encode() + _data({"type": name, **fields})


_DONE = b"data: [DONE]\n\n"


class NativeStream:
    def __init__(self, payload: Native):
        pass

    def start(self, *, text=True, usage=None) -> bytes:
        return b""

    def delta(self, text: str) -> bytes:
        return _data({"delta": text})

    def finish(self, usage=None, *, calls: tuple[Call, ...] = ()) -> bytes:
        result = accounting(Native, usage)
        if calls:
            result["calls"] = [item.model_dump(exclude_none=True) for item in calls]
        return (_data(result) if result else b"") + _DONE

    def error(self) -> bytes:
        return b'event: error\ndata: {"error":"model_failed"}\n\n'


class ChatStream:
    def __init__(self, payload: Chat):
        self.metered = payload.stream_options and payload.stream_options.include_usage
        self.header = payload.render("")
        del self.header["choices"]
        self.header["object"] = "chat.completion.chunk"

    def _chunk(self, delta: dict, reason: str | None = None) -> bytes:
        choice = {"index": 0, "delta": delta, "finish_reason": reason}
        return _data({**self.header, "choices": [choice]})

    def start(self, *, text=True, usage=None) -> bytes:
        return self._chunk({"role": "assistant"})

    def delta(self, text: str) -> bytes:
        return self._chunk({"content": text})

    def finish(self, usage=None, *, calls: tuple[Call, ...] = ()) -> bytes:
        totals = (
            _data({**self.header, "choices": [], **accounting(Chat, usage)})
            if self.metered and usage
            else b""
        )
        parts = [
            self._chunk({"tool_calls": [{"index": i, **wire.chat_call(call)}]})
            for i, call in enumerate(calls)
        ]
        return b"".join(parts) + self._chunk({}, "tool_calls" if calls else "stop") + totals + _DONE

    def error(self) -> bytes:
        return _data(error_body(Chat, 502))


class ResponsesStream:
    def __init__(self, payload: Responses):
        self.result = payload.render("")
        self.item = self.result["output"][0]
        self.part = self.item["content"][0]
        self.location = {"item_id": self.item["id"], "output_index": 0, "content_index": 0}
        self.sequence = count()
        self.fragments: list[str] = []

    def _emit(self, name: str, /, **fields) -> bytes:
        return _event(f"response.{name}", sequence_number=next(self.sequence), **fields)

    def start(self, *, text=True, usage=None) -> bytes:
        response = {**self.result, "status": "in_progress", "output": []}
        started = self._emit("created", response=response) + self._emit(
            "in_progress", response=response
        )
        if not text:
            self.result["output"] = []
            return started
        item = {**self.item, "status": "in_progress", "content": []}
        return (
            started
            + self._emit("output_item.added", output_index=0, item=item)
            + self._emit("content_part.added", **self.location, part=self.part)
        )

    def delta(self, text: str) -> bytes:
        self.fragments.append(text)
        return self._emit("output_text.delta", **self.location, delta=text, logprobs=[])

    def finish(self, usage=None, *, calls: tuple[Call, ...] = ()) -> bytes:
        self.result.update(accounting(Responses, usage))
        frames = []
        if self.fragments:
            text = self.part["text"] = "".join(self.fragments)
            frames.extend(
                (
                    self._emit("output_text.done", **self.location, text=text, logprobs=[]),
                    self._emit("content_part.done", **self.location, part=self.part),
                    self._emit("output_item.done", output_index=0, item=self.item),
                )
            )
        for call in calls:
            index = len(self.result["output"])
            item = wire.response_call(call, output=True)
            self.result["output"].append(item)
            location = {"item_id": item["id"], "output_index": index}
            opening = {**item, "status": "in_progress", "arguments": ""}
            frames.extend(
                (
                    self._emit("output_item.added", output_index=index, item=opening),
                    self._emit(
                        "function_call_arguments.delta", **location, delta=item["arguments"]
                    ),
                    self._emit(
                        "function_call_arguments.done",
                        **location,
                        name=item["name"],
                        arguments=item["arguments"],
                    ),
                    self._emit("output_item.done", output_index=index, item=item),
                )
            )
        frames.append(self._emit("completed", response=self.result))
        return b"".join(frames)

    def error(self) -> bytes:
        error = {"code": "server_error", "message": "model_failed"}
        response = {**self.result, "status": "failed", "output": [], "error": error}
        return self._emit("failed", response=response)


class MessagesStream:
    def __init__(self, payload: Messages):
        self.message = payload.render("")

    def start(self, *, text=True, usage=None) -> bytes:
        message = {
            **self.message,
            "content": [],
            "stop_reason": None,
            **accounting(Messages, usage),
        }
        self.has_text = text
        opening = _event("message_start", message=message)
        if not text:
            return opening
        return opening + _event(
            "content_block_start", index=0, content_block=self.message["content"][0]
        )

    def delta(self, text: str) -> bytes:
        return _event("content_block_delta", index=0, delta={"type": "text_delta", "text": text})

    def finish(self, usage=None, *, calls: tuple[Call, ...] = ()) -> bytes:
        frames = [_event("content_block_stop", index=0)] if self.has_text else []
        for i, call in enumerate(calls, start=int(self.has_text)):
            opening = {**wire.anthropic_call(call), "input": {}}
            raw = json.dumps(call.arguments, ensure_ascii=False, separators=(",", ":"))
            frames.extend(
                (
                    _event("content_block_start", index=i, content_block=opening),
                    _event(
                        "content_block_delta",
                        index=i,
                        delta={"type": "input_json_delta", "partial_json": raw},
                    ),
                    _event("content_block_stop", index=i),
                )
            )
        frames.append(
            _event(
                "message_delta",
                delta={"stop_reason": "tool_use" if calls else "end_turn", "stop_sequence": None},
                **accounting(Messages, usage),
            )
        )
        return b"".join(frames) + _event("message_stop")

    def error(self) -> bytes:
        return b"event: error\n" + _data(error_body(Messages, 502))


class GeminiStream:
    def __init__(self, payload: Gemini):
        self.payload = payload

    def start(self, *, text=True, usage=None) -> bytes:
        return b""

    def delta(self, text: str) -> bytes:
        chunk = self.payload.render(text)
        del chunk["candidates"][0]["finishReason"]
        return _data(chunk)

    def finish(self, usage=None, *, calls: tuple[Call, ...] = ()) -> bytes:
        final = (
            self.payload.render("", calls)
            if calls
            else {"candidates": [{"index": 0, "finishReason": "STOP"}]}
        )
        return _data({**final, **accounting(Gemini, usage)})

    def error(self) -> bytes:
        return _data(error_body(Gemini, 502))


STREAMS = {
    Native: NativeStream,
    Chat: ChatStream,
    Responses: ResponsesStream,
    Messages: MessagesStream,
    Gemini: GeminiStream,
}
