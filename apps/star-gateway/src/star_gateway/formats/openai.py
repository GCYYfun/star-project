"""Keep Chat's nested function objects separate from Responses' flat input items."""

import time
from typing import Literal
from uuid import uuid4

from pydantic import AliasChoices, Field, StrictBool
from star_model import AssistantCalls, Call, Function, Message, NamedTool, Request, ToolResult, wire

from .base import Block, Schema, TextFormat, TextPart, join

type Mode = Literal["auto", "none", "required"]


class ChatInput(Schema):
    role: Literal["system", "developer", "user", "assistant"]
    content: str | tuple[Block, ...] = Field(min_length=1)


class ChatTool(Schema):
    type: Literal["function"]
    function: Function


class ChatChoice(Schema):
    type: Literal["function"]
    function: NamedTool


class Arguments(Schema):
    name: str
    arguments: str


class ChatCall(Schema):
    id: str
    type: Literal["function"]
    function: Arguments

    def decode(self):
        return Call.from_json(
            id=self.id, name=self.function.name, arguments=self.function.arguments
        )


class ChatCalls(Schema):
    role: Literal["assistant"]
    content: str | None = None
    tool_calls: tuple[ChatCall, ...] = Field(min_length=1)


class ChatResult(Schema):
    role: Literal["tool"]
    tool_call_id: str
    content: str


class StreamOptions(Schema):
    include_usage: StrictBool = False


def _text(item):
    return Message(
        role="system" if item.role == "developer" else item.role, content=join(item.content)
    )


class Chat(TextFormat):
    stream_options: StreamOptions | None = None
    messages: tuple[ChatInput | ChatCalls | ChatResult, ...] = Field(min_length=1)
    tools: tuple[ChatTool, ...] = Field(default=(), min_length=1)
    tool_choice: Mode | ChatChoice = "auto"
    max_tokens: int | None = Field(
        default=None,
        strict=True,
        validation_alias=AliasChoices("max_tokens", "max_completion_tokens"),
    )

    def normalize(self) -> Request:
        messages = []
        for item in self.messages:
            if isinstance(item, ChatCalls):
                calls = tuple(call.decode() for call in item.tool_calls)
                messages.append(AssistantCalls(content=item.content or None, calls=calls))
            elif isinstance(item, ChatResult):
                messages.append(ToolResult(call_id=item.tool_call_id, content=item.content))
            else:
                messages.append(_text(item))
        choice = self.tool_choice
        return Request(
            model=self.model,
            messages=tuple(messages),
            max_tokens=self.max_tokens,
            tools=tuple(t.function for t in self.tools),
            tool_choice=choice.function if isinstance(choice, ChatChoice) else choice,
        )

    def render(self, text: str, calls: tuple[Call, ...] = ()) -> dict:
        message = {"role": "assistant", "content": text}
        if calls:
            message.update(content=text or None, tool_calls=list(map(wire.chat_call, calls)))
        return {
            "object": "chat.completion",
            "id": f"chatcmpl-{uuid4().hex}",
            "model": self.model,
            "created": int(time.time()),
            "choices": [
                {"index": 0, "message": message, "finish_reason": "tool_calls" if calls else "stop"}
            ],
        }


class ResponseBlock(TextPart):
    type: Literal["input_text", "output_text"]
    annotations: tuple = Field(default=(), max_length=0)


class ResponseInput(Schema):
    type: Literal["message"] = "message"
    role: Literal["system", "developer", "user", "assistant"]
    content: str | tuple[ResponseBlock, ...] = Field(min_length=1)
    id: str | None = None
    status: Literal["completed"] | None = None


class ResponseTool(Function):
    type: Literal["function"]


class ResponseChoice(Schema):
    type: Literal["function"]
    name: str


class ResponseCall(Arguments):
    type: Literal["function_call"]
    call_id: str
    id: str | None = None
    status: Literal["completed"] | None = None


class ResponseResult(Schema):
    type: Literal["function_call_output"]
    call_id: str
    output: str


class Responses(TextFormat):
    input: str | tuple[ResponseInput | ResponseCall | ResponseResult, ...] = Field(min_length=1)
    instructions: str | None = None
    max_output_tokens: int | None = Field(default=None, strict=True)
    store: StrictBool = False
    tools: tuple[ResponseTool, ...] = Field(default=(), min_length=1)
    tool_choice: Mode | ResponseChoice = "auto"

    def _history(self):
        if self.instructions:
            yield Message(role="system", content=self.instructions)
        if isinstance(self.input, str):
            yield Message(role="user", content=self.input)
            return
        calls = []
        for item in self.input:
            if isinstance(item, ResponseCall):
                calls.append(
                    Call.from_json(id=item.call_id, name=item.name, arguments=item.arguments)
                )
                continue
            if calls:
                yield AssistantCalls(calls=tuple(calls))
                calls = []
            if isinstance(item, ResponseResult):
                yield ToolResult(call_id=item.call_id, content=item.output)
            else:
                yield _text(item)
        if calls:
            raise ValueError("missing function output")

    def normalize(self) -> Request:
        if self.store:
            raise ValueError("response storage is unsupported")
        choice = self.tool_choice
        return Request(
            model=self.model,
            messages=tuple(self._history()),
            max_tokens=self.max_output_tokens,
            tools=tuple(Function(**tool.model_dump(exclude={"type"})) for tool in self.tools),
            tool_choice=NamedTool(name=choice.name)
            if isinstance(choice, ResponseChoice)
            else choice,
        )

    def render(self, text: str, calls: tuple[Call, ...] = ()) -> dict:
        items = []
        if text or not calls:
            items.append(
                {
                    "type": "message",
                    "id": f"msg_{uuid4().hex}",
                    "role": "assistant",
                    "status": "completed",
                    "content": [{"type": "output_text", "text": text, "annotations": []}],
                }
            )
        items.extend(wire.response_call(call, output=True) for call in calls)
        return {
            "object": "response",
            "id": f"resp_{uuid4().hex}",
            "model": self.model,
            "created_at": int(time.time()),
            "status": "completed",
            "output": items,
        }
