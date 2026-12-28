"""Independent HTTP consumers. There are no Star packages on this interpreter's path."""

import argparse
import json
import sys
from importlib.metadata import version
from pathlib import Path
from traceback import walk_tb

from anthropic import Anthropic
from google import genai
from google.genai import types
from openai import OpenAI

MODEL = "station"
USER = {"role": "user", "content": "潮位如何？"}
PARAMETERS = {
    "type": "object",
    "properties": {"point": {"type": "string"}},
    "required": ["point"],
    "additionalProperties": False,
}
FUNCTION = {"name": "measure", "description": "Read the tide", "parameters": PARAMETERS}


def chat(client):
    assert client.models.retrieve(MODEL).id == MODEL
    assert [model.id for model in client.models.list()] == [MODEL]
    messages = [USER]
    create = client.chat.completions.create
    response = create(model=MODEL, messages=messages)
    assert response.choices[0].message.content == "星港"
    assert response.usage.total_tokens == 12
    with create(model=MODEL, messages=messages, stream=True) as stream:
        assert "".join(c.choices[0].delta.content or "" for c in stream if c.choices) == "星港"

    tools = [{"type": "function", "function": FUNCTION}]
    first = create(model=MODEL, messages=messages, tools=tools).choices[0].message
    (call,) = first.tool_calls
    assert json.loads(call.function.arguments) == {"point": "bay"}
    result = {"role": "tool", "tool_call_id": call.id, "content": "68"}
    done = create(model=MODEL, messages=[USER, first, result], tools=tools)
    assert done.choices[0].message.content == "水位68"


def responses(client):
    api = client.responses
    response = api.create(model=MODEL, input="你好")
    assert response.output_text == "星港" and response.usage.total_tokens == 12
    with api.stream(model=MODEL, input="你好") as stream:
        assert stream.get_final_response().output_text == "星港"

    tools = [dict(type="function", **FUNCTION)]
    with api.stream(model=MODEL, input=[USER], tools=tools) as stream:
        first = stream.get_final_response()
    (call,) = first.output
    assert call.name == "measure" and json.loads(call.arguments) == {"point": "bay"}
    result = {"type": "function_call_output", "call_id": call.call_id, "output": "68"}
    done = api.create(model=MODEL, input=[USER, *first.output, result], tools=tools)
    assert done.output_text == "水位68"


def messages(client):
    api = client.messages
    options = dict(model=MODEL, messages=[USER], max_tokens=128)
    response = api.create(**options)
    assert response.content[0].text == "星港" and response.usage.input_tokens == 7
    with api.stream(**options) as stream:
        assert "".join(stream.text_stream) == "星港"
        final = stream.get_final_message()
        assert final.stop_reason == "end_turn" and final.usage.output_tokens == 2
        assert final.usage.input_tokens == 7
    with api.stream(
        model=MODEL, messages=[{"role": "user", "content": "unmetered"}], max_tokens=32
    ) as stream:
        final = stream.get_final_message()
        assert final.content[0].text == "未计量"
        assert final.usage.output_tokens is None

    tools = [{"name": "measure", "description": "Read the tide", "input_schema": PARAMETERS}]
    with api.stream(**options, tools=tools) as stream:
        first = stream.get_final_message()
    (call,) = first.content
    assert call.name == "measure" and call.input == {"point": "bay"}
    result = {"type": "tool_result", "tool_use_id": call.id, "content": "68"}
    options["messages"].extend(
        [
            {"role": "assistant", "content": first.content},
            {"role": "user", "content": [result]},
        ]
    )
    done = api.create(**options, tools=tools)
    assert done.content[0].text == "水位68"


def gemini(client):
    api = client.models
    first = api.generate_content(model=MODEL, contents="你好")
    assert first.text == "星港" and first.usage_metadata.total_token_count == 12
    stream = api.generate_content_stream(model=MODEL, contents="你好")
    assert "".join(chunk.text or "" for chunk in stream) == "星港"

    tool = types.FunctionDeclaration(name="measure", parameters_json_schema=PARAMETERS)
    config = types.GenerateContentConfig(tools=[types.Tool(function_declarations=[tool])])
    user = types.Content(role="user", parts=[types.Part(text=USER["content"])])
    response = api.generate_content(model=MODEL, contents=[user], config=config)
    (call,) = response.function_calls
    assert call.name == "measure" and call.args == {"point": "bay"}
    output = types.FunctionResponse(id=call.id, name=call.name, response={"output": "68"})
    result = types.Content(role="user", parts=[types.Part(function_response=output)])
    history = [user, response.candidates[0].content, result]
    done = api.generate_content(model=MODEL, contents=history, config=config)
    assert done.text == "水位68"


def main(port: int, evidence: Path | None = None) -> None:
    token = sys.stdin.read()
    base = f"http://127.0.0.1:{port}"
    print({name: version(name) for name in ("openai", "anthropic", "google-genai")})
    failures = []
    rows = []
    with (
        OpenAI(base_url=base + "/v1", api_key=token, max_retries=0, timeout=8) as oa,
        Anthropic(base_url=base, api_key=token, max_retries=0, timeout=8) as ant,
        genai.Client(
            api_key=token,
            http_options=types.HttpOptions(
                base_url=base,
                api_version="v1beta",
                timeout=8000,
                retry_options=types.HttpRetryOptions(attempts=1),
            ),
        ) as google,
    ):
        for verify, client in ((chat, oa), (responses, oa), (messages, ant), (gemini, google)):
            row = dict(test=verify.__name__, phase="call", line=verify.__code__.co_firstlineno)
            try:
                verify(client)
            except Exception as exc:
                failures.append(exc)
                row["status"] = "failed"
                row["reason"] = "assertion" if isinstance(exc, AssertionError) else "execution"
                for frame, line in walk_tb(exc.__traceback__):
                    if frame.f_code is verify.__code__:
                        row["line"] = line
                print(verify.__name__, "FAILED", type(exc).__name__)
            else:
                row["status"] = "passed"
                print(verify.__name__, "text + streaming + function round trip OK")
            rows.append(row)
    if evidence:
        # The receiving process needs no client responses, exception bodies or credentials.
        evidence.write_text(json.dumps(rows), encoding="utf-8")
    if failures:
        raise ExceptionGroup("SDK compatibility", failures)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("port", type=int)
    cli.add_argument("--star-evidence", type=Path)
    options = cli.parse_args()
    main(options.port, options.star_evidence)
