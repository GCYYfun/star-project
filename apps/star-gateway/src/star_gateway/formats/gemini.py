"""GenerateContent carries its model and operation in the URL."""

import json
from typing import Literal
from uuid import uuid4

from pydantic import AliasChoices, Field, JsonValue
from star_model import AssistantCalls, Call, Function, Message, NamedTool, Request, ToolResult, wire

from .base import Schema, TextPart, join


def _schema(source):
    """Gemini's Schema enum uses upper case. JSON Schema already uses lower case."""
    obj = dict(source)
    if isinstance(obj.get("type"), str):
        obj["type"] = obj["type"].lower()
    if isinstance(obj.get("properties"), dict):
        obj["properties"] = {
            k: _schema(v) if isinstance(v, dict) else v for k, v in obj["properties"].items()
        }
    if isinstance(obj.get("items"), dict):
        obj["items"] = _schema(obj["items"])
    return obj


class Declaration(Schema):
    name: str
    description: str = ""
    parameters: dict[str, JsonValue] = Field(
        validation_alias=AliasChoices(
            "parametersJsonSchema", "parameters_json_schema", "parameters"
        ),
        default_factory=lambda: {"type": "object", "additionalProperties": False},
    )

    def definition(self):
        return Function(
            name=self.name, description=self.description, parameters=_schema(self.parameters)
        )


class Declarations(Schema):
    functions: tuple[Declaration, ...] = Field(alias="functionDeclarations", min_length=1)


class Calling(Schema):
    mode: Literal["AUTO", "ANY", "NONE"] = "AUTO"
    names: tuple[str, ...] = Field(default=(), alias="allowedFunctionNames")

    def policy(self):
        if self.names:
            if self.mode != "ANY" or len(self.names) != 1:
                raise ValueError("expected one named function")
            return NamedTool(name=self.names[0])
        return {"AUTO": "auto", "ANY": "required", "NONE": "none"}[self.mode]


class ToolConfig(Schema):
    config: Calling = Field(alias="functionCallingConfig")


class FunctionCall(Schema):
    name: str
    id: str | None = None
    args: dict[str, JsonValue] = Field(default_factory=dict)


class Use(Schema):
    call: FunctionCall = Field(alias="functionCall")
    signature: str | None = Field(default=None, alias="thoughtSignature")


class FunctionResponse(Schema):
    id: str | None = None
    name: str
    response: dict[str, JsonValue]


class Result(Schema):
    result: FunctionResponse = Field(alias="functionResponse")

    def read(self, pending: dict[str, str]):
        fn = self.result
        if fn.id is None:
            matches = [key for key, name in pending.items() if name == fn.name]
            if len(matches) != 1:
                raise ValueError("ambiguous function result")
            key = matches[0]
        else:
            key = fn.id
        if pending.pop(key, None) != fn.name:
            raise ValueError("function result mismatch")
        data = fn.response
        if set(data) == {"output"} and isinstance(data["output"], str):
            content = data["output"]
        else:
            content = json.dumps(data, separators=(",", ":"), allow_nan=False, ensure_ascii=False)
        return ToolResult(call_id=key, content=content)


class Content(Schema):
    role: Literal["user", "model"] = "user"
    parts: tuple[TextPart | Use | Result, ...] = Field(min_length=1)

    def history(self, pending: dict[str, str]):
        text = []
        calls = []
        for part in self.parts:
            if isinstance(part, TextPart) and not calls:
                text.append(part.text)
            elif isinstance(part, Use) and self.role == "model":
                fn = part.call
                call = Call(
                    id=fn.id if fn.id is not None else f"call_{uuid4().hex}",
                    name=fn.name,
                    arguments=fn.args,
                    signature=part.signature,
                )
                calls.append(call)
                pending[call.id] = call.name
            elif isinstance(part, Result) and self.role == "user" and not text:
                yield part.read(pending)
            else:
                raise ValueError("invalid content order")
        if calls:
            yield AssistantCalls(content="".join(text) or None, calls=tuple(calls))
        elif text:
            yield Message(
                role="assistant" if self.role == "model" else "user", content="".join(text)
            )


class Instruction(Schema):
    role: Literal["system", "user"] | None = None
    parts: tuple[TextPart, ...] = Field(min_length=1)


class GenerationConfig(Schema):
    max_tokens: int | None = Field(default=None, alias="maxOutputTokens", strict=True)


class Gemini(Schema):
    contents: tuple[Content, ...] = Field(min_length=1)
    system: Instruction | None = Field(default=None, alias="systemInstruction")
    config: GenerationConfig = Field(default_factory=GenerationConfig, alias="generationConfig")
    tools: tuple[Declarations, ...] = ()
    tool_config: ToolConfig | None = Field(default=None, alias="toolConfig")

    def normalize(self, model: str) -> Request:
        messages = []
        pending = {}
        if self.system:
            messages.append(Message(role="system", content=join(self.system.parts)))
        for item in self.contents:
            messages.extend(item.history(pending))
        return Request(
            model=model,
            messages=tuple(messages),
            max_tokens=self.config.max_tokens,
            tools=tuple(fn.definition() for group in self.tools for fn in group.functions),
            tool_choice=self.tool_config.config.policy() if self.tool_config else "auto",
        )

    def render(self, text: str, calls: tuple[Call, ...] = ()) -> dict:
        parts = [{"text": text}] if text or not calls else []
        return {
            "candidates": [
                {
                    "index": 0,
                    "content": {"role": "model", "parts": [*parts, *map(wire.gemini_call, calls)]},
                    "finishReason": "STOP",
                }
            ]
        }
