"""Function declarations, proposals and correlated results. No function execution."""

import json
from functools import lru_cache
from typing import Annotated, Literal

from jsonschema import Draft202012Validator
from jsonschema.exceptions import SchemaError
from pydantic import BaseModel, ConfigDict, Field, JsonValue, field_validator
from referencing import Registry

from .objects import loads
from .runtime import ModelError

type Name = Annotated[str, Field(pattern=r"^[A-Za-z0-9_-]{1,64}$")]
type CallID = Annotated[str, Field(min_length=1, max_length=256)]
type Object = dict[str, JsonValue]

MAX_CALLS = 32
MAX_ARGUMENTS = 256 * 1024


class Value(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True, allow_inf_nan=False)


def encode(obj: Object) -> str:
    raw = json.dumps(obj, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
    if len(raw.encode()) > MAX_ARGUMENTS:
        raise ValueError("object exceeds function limits")
    return raw


def decode(raw: str) -> Object:
    if not isinstance(raw, str) or len(raw.encode()) > MAX_ARGUMENTS:
        raise ValueError("invalid argument string")
    return loads(raw)


@lru_cache(maxsize=128)
def _schema(raw: str):
    obj = json.loads(raw)
    if obj.get("type") != "object":
        raise ValueError("function parameters require an object schema")
    try:
        Draft202012Validator.check_schema(obj)
        # External references can never initiate I/O on behalf of a caller.
        return Draft202012Validator(obj, registry=Registry())
    except (SchemaError, RecursionError, TypeError, ValueError):
        raise ValueError("invalid function schema") from None


class Function(Value):
    name: Name
    description: str = Field(default="", max_length=8192)
    parameters: Object = Field(
        default_factory=lambda: {"type": "object", "additionalProperties": False}
    )
    strict: bool = False

    @field_validator("parameters")
    @classmethod
    def valid_schema(cls, obj):
        _schema(encode(obj))
        return obj

    def accepts(self, arguments: Object) -> bool:
        try:
            return _schema(encode(self.parameters)).is_valid(arguments)
        except Exception:
            raise ModelError("invalid_function_schema") from None


class NamedTool(Value):
    name: Name


type ToolChoice = Literal["auto", "required", "none"] | NamedTool


class ToolResult(Value):
    role: Literal["tool"] = "tool"
    call_id: CallID
    content: str


class Call(Value):
    id: CallID
    name: Name
    arguments: Object
    # Only the Gemini and native codecs understand this provider-owned token.
    signature: str | None = Field(default=None, min_length=1, max_length=65536, repr=False)

    @field_validator("arguments")
    @classmethod
    def bounded(cls, obj):
        encode(obj)
        return obj

    @classmethod
    def from_json(cls, *, id: str, name: str, arguments: str) -> "Call":
        return cls(id=id, name=name, arguments=decode(arguments))

    def result(self, content: str) -> ToolResult:
        return ToolResult(call_id=self.id, content=content)


class AssistantCalls(Value):
    role: Literal["assistant"] = "assistant"
    content: str | None = Field(default=None, min_length=1)
    calls: tuple[Call, ...] = Field(min_length=1, max_length=MAX_CALLS)


def verify(tools: tuple[Function, ...], choice: ToolChoice, calls: list[Call], used: set[str]):
    """Reject the entire group on conflict, even if earlier calls were individually valid."""
    if not calls and (choice == "required" or isinstance(choice, NamedTool)):
        raise ModelError("missing_function_call")
    declared = {f.name: f for f in tools}
    for call in calls:
        if call.id in used:
            raise ModelError("duplicate_call_id")
        used.add(call.id)
        if (
            call.name not in declared
            or choice == "none"
            or (isinstance(choice, NamedTool) and call.name != choice.name)
        ):
            raise ModelError("unexpected_function")
        if not declared[call.name].accepts(call.arguments):
            raise ModelError("invalid_function_arguments")
