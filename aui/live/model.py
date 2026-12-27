"""A single text-only Star Model call using the local Codex App Server login."""

import asyncio
import json
import os
import signal
import sys
from collections.abc import AsyncIterator
from contextlib import aclosing
from tempfile import TemporaryDirectory

from star_model import Message, Model, ModelError, Request


class CodexText:
    """A short-lived, environment-free thread. No account file or token is read by Chat."""

    def __init__(self, effort: str) -> None:
        self.effort = effort

    async def stream(self, request: Request) -> AsyncIterator[str]:
        with TemporaryDirectory(prefix="aui-chat-") as folder:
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
                async with aclosing(self._answer(process, folder, request)) as answer:
                    async for delta in answer:
                        yield delta
            finally:
                if process.stdin:
                    process.stdin.close()
                if process.returncode is None:
                    try:
                        await asyncio.wait_for(process.wait(), 0.75)
                    except TimeoutError:
                        process.kill()
                        await process.wait()

    async def _answer(
        self, process: asyncio.subprocess.Process, folder: str, request: Request
    ) -> AsyncIterator[str]:
        reader, writer = process.stdout, process.stdin
        assert reader and writer
        sequence = 0

        async def receive() -> dict:
            line = await reader.readline()
            if not line:
                raise ModelError("disconnected")
            event = json.loads(line)
            # Fail closed on tool/approval requests and RPC failures.
            if "error" in event or ("id" in event and "method" in event):
                raise ModelError("unexpected_rpc")
            return event

        async def send(method: str, params: dict, *, notify: bool = False) -> dict:
            nonlocal sequence
            sequence += 1
            msg = {"method": method, "params": params}
            if not notify:
                msg["id"] = sequence
            writer.write((json.dumps(msg) + "\n").encode())
            await writer.drain()
            if notify:
                return {}
            while True:
                event = await receive()
                if event.get("id") == sequence:
                    return event["result"]

        await send(
            "initialize",
            {
                "clientInfo": {"name": "aui_chat", "version": "0.1.0"},
                "capabilities": {"experimentalApi": True},
            },
        )
        await send("initialized", {}, notify=True)
        # An empty mcp_servers table can merge with user settings. Explicitly turn off
        # each configured entry for this thread, then check the effective tool list.
        servers = (await send("config/read", {}))["config"].get("mcp_servers") or {}
        config = {f"mcp_servers.{name}.enabled": False for name in servers}
        system, *history, question = request.messages
        session = await send(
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
                "model": request.model,
                "allowProviderModelFallback": False,
                "baseInstructions": "你是 AUI Chat 的对话助手。仅生成面向用户的回答。禁止使用工具、访问文件、网络或执行操作。",
                "developerInstructions": system.content,
            },
        )
        thread = session["thread"]
        if (
            not thread["ephemeral"]
            or session.get("instructionSources")
            or session["model"] != request.model
            or session["modelProvider"] != "openai"
        ):
            raise ModelError("unavailable_thread")
        thread_id = thread["id"]
        inventory = await send("mcpServerStatus/list", {"threadId": thread_id})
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
        turn = await send(
            "turn/start",
            {
                "threadId": thread_id,
                "environments": [],
                "effort": self.effort,
                "input": [{"type": "text", "text": prompt}],
            },
        )
        turn_id = turn["turn"]["id"]
        item_id = None
        while True:
            event = await receive()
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
                elif item["type"] not in ("userMessage", "reasoning", "agentMessage"):
                    raise ModelError("unexpected_item")
            elif method == "item/agentMessage/delta" and item_id and params["itemId"] == item_id:
                yield params["delta"]


async def main() -> None:
    task = asyncio.current_task()
    assert task
    asyncio.get_running_loop().add_signal_handler(signal.SIGTERM, task.cancel)
    data = json.loads(sys.stdin.buffer.readline(262144))
    messages = [Message(role="system", content=data["instructions"])]
    for pair in data["history"]:
        messages.extend(
            (
                Message(role="user", content=pair["user"]),
                Message(role="assistant", content=pair["assistant"]),
            )
        )
    messages.append(Message(role="user", content=data["question"]))
    request = Request(messages=tuple(messages), model=data["model"])
    async with (
        asyncio.timeout(90),
        aclosing(Model(CodexText(data["effort"])).stream(request)) as stream,
    ):
        async for delta in stream:
            print(json.dumps(delta, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except (Exception, asyncio.CancelledError):
        # Never relay requests, CLI output or credentials to the browser.
        sys.exit(1)
