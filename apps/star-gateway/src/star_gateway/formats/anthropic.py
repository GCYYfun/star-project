"""Translate ordered text, tool_use and tool_result content blocks."""

from typing import Literal
from uuid import uuid4

from pydantic import Field, JsonValue, StrictBool
from star_model import AssistantCalls, Call, Function, Message, NamedTool, Request, ToolResult, wire

from .base import Block, Schema, TextFormat, join


class Declaration(Schema):
    name: str
    description: str = ""
    input_schema: dict[str, JsonValue]
    strict: StrictBool = False

    def definition(self):
        return Function(
            name=self.name,
            description=self.description,
            parameters=self.input_schema,
            strict=self.strict,
        )


class Selection(Schema):
    type: Literal["tool", "auto", "any", "none"]
    name: str | None = None

    def choice(self):
        if self.type == "tool" and self.name:
            return NamedTool(name=self.name)
        if self.type == "tool" or self.name is not None:
            raise ValueError("invalid tool choice")
        return "required" if self.type == "any" else self.type


class Use(Schema):
    type: Literal["tool_use"]
    id: str
    name: str
    input: dict[str, JsonValue]


class Result(Schema):
    type: Literal["tool_result"]
    tool_use_id: str
    content: str | tuple[Block, ...]


class Turn(Schema):
    role: Literal["assistant", "user"]
    content: str | tuple[Block | Use | Result, ...] = Field(min_length=1)

    def history(self):
        if isinstance(self.content, str):
            yield Message(role=self.role, content=self.content)
            return
        text = []
        calls = []
        for item in self.content:
            if isinstance(item, Block) and not calls:
                text.append(item.text)
            elif isinstance(item, Use) and self.role == "assistant":
                calls.append(Call(id=item.id, name=item.name, arguments=item.input))
            elif isinstance(item, Result) and self.role == "user" and not text:
                yield ToolResult(call_id=item.tool_use_id, content=join(item.content))
            else:
                raise ValueError("invalid content order")
        if calls:
            yield AssistantCalls(content="".join(text) or None, calls=tuple(calls))
        elif text:
            yield Message(role=self.role, content="".join(text))


class Messages(TextFormat):
    messages: tuple[Turn, ...] = Field(min_length=1)
    max_tokens: int = Field(strict=True)
    system: str | tuple[Block, ...] | None = None
    tools: tuple[Declaration, ...] = ()
    tool_choice: Selection | None = None

    def normalize(self) -> Request:
        messages = []
        if self.system is not None:
            messages.append(Message(role="system", content=join(self.system)))
        for item in self.messages:
            messages.extend(item.history())
        return Request(
            model=self.model,
            messages=tuple(messages),
            max_tokens=self.max_tokens,
            tools=tuple(t.definition() for t in self.tools),
            tool_choice=self.tool_choice.choice() if self.tool_choice else "auto",
        )

    def render(self, text: str, calls: tuple[Call, ...] = ()) -> dict:
        parts = [{"type": "text", "text": text}] if text or not calls else []
        return {
            "id": f"msg_{uuid4().hex}",
            "type": "message",
            "role": "assistant",
            "model": self.model,
            "content": [*parts, *map(wire.anthropic_call, calls)],
            "stop_reason": "tool_use" if calls else "end_turn",
            "stop_sequence": None,
        }
