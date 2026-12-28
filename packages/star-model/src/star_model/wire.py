"""Pure projections of validated messages. No network, sessions or tool execution."""

from collections.abc import Iterable
from uuid import uuid4

from .core import Message, Request
from .functions import AssistantCalls, Call, NamedTool, ToolResult, encode
from .objects import loads as loads

type History = Iterable[Message | AssistantCalls | ToolResult]


def chat_call(call: Call):
    return {
        "id": call.id,
        "type": "function",
        "function": {"name": call.name, "arguments": encode(call.arguments)},
    }


def response_call(call: Call, *, output=False):
    result = {
        "type": "function_call",
        "call_id": call.id,
        "name": call.name,
        "arguments": encode(call.arguments),
    }
    if output:
        result.update(id=f"fc_{uuid4().hex}", status="completed")
    return result


def anthropic_call(call: Call):
    return {"type": "tool_use", "id": call.id, "name": call.name, "input": call.arguments}


def gemini_call(call: Call):
    part = {"functionCall": {"id": call.id, "name": call.name, "args": call.arguments}}
    if call.signature:
        part["thoughtSignature"] = call.signature
    return part


def openai_options(request: Request, *, chat=False):
    if not request.tools:
        return {}
    tools = []
    for tool in request.tools:
        value = tool.model_dump()
        tools.append({"type": "function", **({"function": value} if chat else value)})
    policy = request.tool_choice
    if isinstance(policy, NamedTool):
        policy = (
            {"type": "function", "function": {"name": policy.name}}
            if chat
            else {"type": "function", "name": policy.name}
        )
    return {"tools": tools, "tool_choice": policy}


def chat_messages(messages: History):
    for item in messages:
        if isinstance(item, AssistantCalls):
            yield {
                "role": "assistant",
                "content": item.content,
                "tool_calls": [chat_call(c) for c in item.calls],
            }
        elif isinstance(item, ToolResult):
            yield {"role": "tool", "tool_call_id": item.call_id, "content": item.content}
        else:
            yield item.model_dump()


def response_inputs(messages: History):
    for item in messages:
        if isinstance(item, AssistantCalls):
            if item.content:
                yield {"role": "assistant", "content": item.content}
            for call in item.calls:
                yield response_call(call)
        elif isinstance(item, ToolResult):
            yield {"type": "function_call_output", "call_id": item.call_id, "output": item.content}
        else:
            yield item.model_dump()


def anthropic_options(request: Request):
    if not request.tools:
        return {}
    tools = [
        dict(
            name=f.name,
            description=f.description,
            input_schema=f.parameters,
            **({"strict": True} if f.strict else {}),
        )
        for f in request.tools
    ]
    policy = request.tool_choice
    if isinstance(policy, NamedTool):
        choice = dict(type="tool", name=policy.name)
    else:
        choice = {"type": "any" if policy == "required" else policy}
    return {"tools": tools, "tool_choice": choice}


def anthropic_messages(messages: History):
    results = []
    for item in messages:
        if isinstance(item, ToolResult):
            results.append(
                {"type": "tool_result", "tool_use_id": item.call_id, "content": item.content}
            )
            continue
        if results:
            yield {"role": "user", "content": results}
            results = []
        if isinstance(item, AssistantCalls):
            parts = [{"type": "text", "text": item.content}] if item.content else []
            yield {"role": "assistant", "content": [*parts, *map(anthropic_call, item.calls)]}
        else:
            yield item.model_dump()
    if results:
        yield {"role": "user", "content": results}


def gemini_options(request: Request):
    if not request.tools:
        return {}
    functions = [
        dict(name=f.name, description=f.description, parametersJsonSchema=f.parameters)
        for f in request.tools
    ]
    choice = request.tool_choice
    if isinstance(choice, NamedTool):
        config = dict(mode="ANY", allowedFunctionNames=[choice.name])
    else:
        config = dict(mode={"auto": "AUTO", "required": "ANY", "none": "NONE"}[choice])
    return {
        "tools": [{"functionDeclarations": functions}],
        "toolConfig": {"functionCallingConfig": config},
    }


def gemini_contents(messages: History):
    names = {}
    results = []
    for item in messages:
        if isinstance(item, ToolResult):
            response = {"output": item.content}
            results.append(
                {
                    "functionResponse": {
                        "id": item.call_id,
                        "name": names[item.call_id],
                        "response": response,
                    }
                }
            )
            continue
        if results:
            yield {"role": "user", "parts": results}
            results = []
        parts = [{"text": item.content}] if item.content else []
        if isinstance(item, AssistantCalls):
            names.update({c.id: c.name for c in item.calls})
            parts.extend(map(gemini_call, item.calls))
        yield {"role": "model" if item.role == "assistant" else "user", "parts": parts}
    if results:
        yield {"role": "user", "parts": results}
