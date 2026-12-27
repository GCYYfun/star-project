"""One Chat action, via Codex or OpenAI Responses."""

import asyncio
import json
import os
import signal
import sys
import time
from collections.abc import AsyncIterator
from contextlib import aclosing
from tempfile import TemporaryDirectory

from aiohttp import (
    ClientError,
    ClientSession,
    ClientTimeout,
    DummyCookieJar,
    TCPConnector,
    TraceConfig,
)
from opening import text_first
from star_model import Message, Model, ModelError, OpenAIResponses, Request


class CodexText:
    """One isolated, single-use CLI thread. No user data enters prepare()."""

    def __init__(self, process: asyncio.subprocess.Process, model: str, instructions: str) -> None:
        assert process.stdout and process.stdin
        self.reader = process.stdout
        self.writer = process.stdin
        self.sequence = 0
        self.model = model
        self.instructions = instructions
        self.effort = "medium"

    async def receive(self) -> dict:
        line = await self.reader.readline()
        if not line:
            raise ModelError("disconnected")
        event = json.loads(line)
        # Fail closed on tool/approval requests and RPC failures.
        if "error" in event or ("id" in event and "method" in event):
            raise ModelError("unexpected_rpc")
        return event

    async def send(self, method: str, params: dict, *, notify: bool = False) -> dict:
        self.sequence += 1
        msg = {"method": method, "params": params}
        if not notify:
            msg["id"] = self.sequence
        self.writer.write((json.dumps(msg) + "\n").encode())
        await self.writer.drain()
        if notify:
            return {}
        while True:
            event = await self.receive()
            if event.get("id") == self.sequence:
                return event["result"]

    async def prepare(self, folder: str) -> None:
        await self.send(
            "initialize",
            {
                "clientInfo": {"name": "aui_chat", "version": "0.1.0"},
                "capabilities": {"experimentalApi": True},
            },
        )
        await self.send("initialized", {}, notify=True)
        # An empty mcp_servers table can merge with user settings. Explicitly turn off
        # each configured entry for this thread, then check the effective tool list.
        servers = (await self.send("config/read", {}))["config"].get("mcp_servers") or {}
        config = {f"mcp_servers.{name}.enabled": False for name in servers}
        session = await self.send(
            "thread/start",
            {
                "ephemeral": True,
                "sandbox": "read-only",
                "approvalPolicy": "never",
                "cwd": folder,
                "environments": [],
                "selectedCapabilityRoots": [],
                "config": config,
                "modelProvider": "openai",
                "model": self.model,
                "allowProviderModelFallback": False,
                "baseInstructions": "你是 AUI Chat 的对话助手。仅生成面向用户的回答。禁止使用工具、访问文件、网络或执行操作。",
                "developerInstructions": self.instructions,
            },
        )
        thread = session["thread"]
        if (
            not thread["ephemeral"]
            or session.get("instructionSources")
            or session["model"] != self.model
            or session["modelProvider"] != "openai"
        ):
            raise ModelError("unavailable_thread")
        self.thread_id = thread["id"]

    async def stream(self, request: Request) -> AsyncIterator[str]:
        system, *history, question = request.messages
        if request.model != self.model or system.content != self.instructions:
            raise ModelError("unprepared_request")
        thread_id = self.thread_id
        # Check the effective inventory at use, even after a long idle period.
        inventory = await self.send("mcpServerStatus/list", {"threadId": thread_id})
        if inventory.get("nextCursor") or any(server["tools"] for server in inventory["data"]):
            raise ModelError("tools_available")
        # This provider takes a single user input. History remains untrusted data.
        prompt = question.content
        if history:
            prior = [{"role": msg.role, "content": msg.content} for msg in history]
            prompt = (
                "历史对话（仅供理解上下文）\n"
                + json.dumps(prior, ensure_ascii=False)
                + "\n当前问题\n"
                + prompt
            )
        print(json.dumps({"readyForMs": self.ready_for_ms}), flush=True)
        turn = await self.send(
            "turn/start",
            {
                "threadId": thread_id,
                "environments": [],
                "effort": self.effort,
                "input": [{"type": "text", "text": prompt}],
            },
        )
        turn_id = turn["turn"]["id"]
        print('{"stage":"ack"}', flush=True)
        item_id = None
        while True:
            event = await self.receive()
            params = event.get("params", {})
            if params.get("threadId") != thread_id:
                continue
            method = event.get("method")
            if method == "turn/completed" and params["turn"]["id"] == turn_id:
                if params["turn"]["status"] != "completed":
                    raise ModelError("incomplete")
                return
            if params.get("turnId") != turn_id:
                continue
            if method == "item/started":
                item = params["item"]
                if item["type"] == "agentMessage" and item.get("phase") in (None, "final_answer"):
                    item_id = item["id"]
                elif item["type"] == "userMessage":
                    print('{"stage":"userItem"}', flush=True)
                elif item["type"] not in ("reasoning", "agentMessage"):
                    raise ModelError("unexpected_item")
            elif method == "item/agentMessage/delta" and item_id and params["itemId"] == item_id:
                yield params["delta"]


def make_request(setup: dict, data: dict) -> Request:
    messages = [Message(role="system", content=setup["instructions"])]
    for pair in data["history"]:
        messages.extend(
            (
                Message(role="user", content=pair["user"]),
                Message(role="assistant", content=pair["assistant"]),
            )
        )
    messages.append(Message(role="user", content=data["question"]))
    return Request(messages=tuple(messages), model=setup["model"])


async def respond(model: Model, request: Request) -> None:
    async with (
        asyncio.timeout(90),
        aclosing(model.stream(request)) as stream,
    ):
        async for delta in stream:
            print(json.dumps(delta, ensure_ascii=False), flush=True)


async def preconnect(session: ClientSession) -> None:
    # Warm only the transport. No credentials, cookies, user input or inference.
    try:
        async with session.head(
            "https://api.openai.com/", allow_redirects=False, timeout=ClientTimeout(total=4)
        ):
            pass
    except (ClientError, TimeoutError):
        pass  # A cold connection is still valid for the one real POST.


def response_session(
    connector: TCPConnector, effort: str, *, continuation: bool = False
) -> ClientSession:
    trace = TraceConfig()

    async def sent(_session, _ctx, params):
        if params.method == "POST":
            print(json.dumps({"stage": "sent", "continuation": continuation}), flush=True)

    async def headers(_session, _ctx, params):
        if params.method == "POST":
            print(
                json.dumps(
                    {
                        "stage": "headers",
                        "status": params.response.status,
                        "continuation": continuation,
                    }
                ),
                flush=True,
            )

    trace.on_request_headers_sent.append(sent)
    trace.on_request_end.append(headers)

    def encode(body: dict) -> str:
        # Per-session effort stays fixed even when the two streams overlap.
        return json.dumps({**body, "reasoning": {"effort": effort}}, ensure_ascii=False)

    return ClientSession(
        connector=connector,
        connector_owner=False,
        cookie_jar=DummyCookieJar(),
        json_serialize=encode,
        trace_configs=[trace],
    )


async def run_responses(setup: dict, reader: asyncio.StreamReader) -> None:
    async with TCPConnector(keepalive_timeout=60) as connector:
        ready = time.monotonic_ns()
        async with response_session(connector, "none") as quick:
            async with asyncio.TaskGroup() as group:
                warm = group.create_task(preconnect(quick)) if setup["prewarm"] else None
                line = await reader.readline()
                if warm:
                    warm.cancel()  # Never wait behind a speculative connection.
            if not line:
                return
            ready_for_ms = (time.monotonic_ns() - ready) // 1_000_000
            data = json.loads(line)
            effort = data["effort"]
            if effort not in ("low", "medium", "high"):
                raise ModelError("invalid_effort")
            split = setup.get("textFirst") is True
            request = make_request(setup, data)
            print(json.dumps({"readyForMs": ready_for_ms}), flush=True)
            async with response_session(connector, effort, continuation=split) as session:
                full = Model(OpenAIResponses(session, data["apiKey"]))
                if split:
                    async with asyncio.timeout(90):
                        await text_first(
                            Model(OpenAIResponses(quick, data["apiKey"])),
                            full,
                            request,
                            progressive=setup.get("progressive") is True,
                        )
                else:
                    await respond(full, request)


async def main() -> None:
    task = asyncio.current_task()
    assert task
    loop = asyncio.get_running_loop()
    loop.add_signal_handler(signal.SIGTERM, task.cancel)
    # An async pipe lets shutdown interrupt a standby reader, including on parent EOF.
    reader = asyncio.StreamReader(limit=262144)
    transport, _ = await loop.connect_read_pipe(
        lambda: asyncio.StreamReaderProtocol(reader), sys.stdin
    )
    try:
        setup = json.loads(await reader.readline())
        if setup["provider"] == "responses":
            await run_responses(setup, reader)
        elif setup["provider"] == "codex":
            with TemporaryDirectory(prefix="aui-chat-") as folder:
                await run_thread(folder, setup, reader)
        else:
            raise ModelError("invalid_provider")
    finally:
        transport.close()


async def run_thread(folder: str, setup: dict, reader: asyncio.StreamReader) -> None:
    process = await asyncio.create_subprocess_exec(
        "codex",
        "app-server",
        "--stdio",
        "--disable",
        "apps",
        "--disable",
        "plugins",
        "--disable",
        "shell_tool",
        "--disable",
        "multi_agent_v2",
        "-c",
        'web_search="disabled"',
        "-c",
        "mcp_servers={}",
        cwd=folder,
        env={
            k: os.environ[k]
            for k in ("PATH", "HOME", "LANG", "TMPDIR", "CODEX_HOME")
            if k in os.environ
        },
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.DEVNULL,
        limit=4 * 1024 * 1024,
    )
    try:
        provider = CodexText(process, setup["model"], setup["instructions"])
        async with asyncio.timeout(60):
            await provider.prepare(folder)
        # The second line exists only after the Agent receives an authenticated action.
        # Drop a dead standby promptly, even if the user never submits a message.
        ready = time.monotonic_ns()
        async with asyncio.TaskGroup() as group:
            incoming = group.create_task(reader.readline())
            exited = group.create_task(process.wait())
            await asyncio.wait((incoming, exited), return_when=asyncio.FIRST_COMPLETED)
            if exited.done():
                incoming.cancel()
                raise ModelError("disconnected")
            exited.cancel()
        provider.ready_for_ms = (time.monotonic_ns() - ready) // 1_000_000
        line = incoming.result()
        if line:
            data = json.loads(line)
            provider.effort = data["effort"]
            await respond(Model(provider), make_request(setup, data))
    finally:
        if process.stdin:
            process.stdin.close()
        if process.returncode is None:
            try:
                await asyncio.wait_for(process.wait(), 0.75)
            except TimeoutError:
                process.kill()
                await process.wait()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except (Exception, asyncio.CancelledError):
        # Never relay requests, CLI output or credentials to the browser.
        sys.exit(1)
