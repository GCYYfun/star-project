"""A bounded, read-only model turn over explicitly granted SWP operations."""

import asyncio
import json
import math
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from uuid import uuid4

from pydantic import BaseModel
from star_model import Call, Function, Model, ModelError, Request
from star_world_protocol import Interaction, Invalid, Operation, RemoteError


@dataclass(frozen=True, slots=True)
class Query[I: BaseModel, O: BaseModel]:
    """A host grant. Only bind endpoints that independently enforce read-only access."""

    name: str
    recipient: str
    operation: Operation[I, O]
    project: Callable[[O], str]

    def definition(self) -> Function:
        op = self.operation
        return Function(
            name=self.name, description=op.description, parameters=op.spec()["input_schema"]
        )

    async def prepare(self, peer: Interaction, call: Call) -> I:
        op = self.operation
        value = op.request.model_validate_json(
            json.dumps(call.arguments, allow_nan=False), strict=True
        )
        remote = await peer.discover(self.recipient, "tool", op.name, op.revision)
        contract = op.spec()
        # Only local descriptions are trusted. Never accept an incompatible
        # change of either payload under an already-granted revision.
        for field in ("input_schema", "output_schema"):
            if json.dumps(remote.get(field), sort_keys=True) != json.dumps(
                contract[field], sort_keys=True
            ):
                raise ModelError("query_contract_changed")
        return value

    async def read(self, peer: Interaction, value: I) -> str:
        output = await self.operation.invoke(
            peer, self.recipient, value, intent=self.operation.description, action_id=uuid4().hex
        )
        text = self.project(output)
        if not isinstance(text, str) or not text:
            raise ModelError("invalid_query_projection")
        return text


class ReadTools:
    """One proposal round and at most one synthesis round. No implicit retries."""

    def __init__(
        self, identity: str, queries: Iterable[Query], *, max_calls=4, max_bytes=16_384, timeout=10
    ):
        if (
            not identity
            or type(max_calls) is not int
            or not 1 <= max_calls <= 32
            or type(max_bytes) is not int
            or max_bytes < 1
            or not math.isfinite(timeout)
            or timeout <= 0
        ):
            raise ValueError("invalid read tools settings")
        self.identity = identity
        self.max_calls = max_calls
        self.max_bytes = max_bytes
        self.timeout = timeout
        self._queries = {}
        for query in queries:
            query.definition()
            if query.name in self._queries or not query.recipient:
                raise ValueError("duplicate or incomplete query")
            self._queries[query.name] = query
        if not 1 <= len(self._queries) <= 128:
            raise ValueError("provide 1 to 128 queries")

    async def _read(self, peer: Interaction, calls: tuple[Call, ...]):
        if len(calls) > self.max_calls:
            raise ModelError("query_limit")
        try:
            async with asyncio.timeout(self.timeout):
                prepared = []
                for call in calls:
                    query = self._queries[call.name]
                    prepared.append((query, call, await query.prepare(peer, call)))
                results = []
                remaining = self.max_bytes
                for query, call, value in prepared:
                    text = await query.read(peer, value)
                    remaining -= len(text.encode())
                    if remaining < 0:
                        raise ModelError("query_result_too_large")
                    results.append(call.result(text))
                return results
        except (Invalid, RemoteError, ConnectionError, TimeoutError, ValueError, KeyError):
            raise ModelError("query_unavailable") from None

    async def answer(
        self, model: Model, peer: Interaction, request: Request, *, required=False
    ) -> str:
        if peer.identity != self.identity:
            raise ValueError("wrong reader identity")
        if request.tools or request.tool_choice != "auto":
            raise ValueError("only the host can grant read functions")
        options = request.model_dump(exclude={"messages", "tools", "tool_choice"})
        first = Request(
            **options,
            messages=request.messages,
            tools=tuple(q.definition() for q in self._queries.values()),
            tool_choice="required" if required else "auto",
        )
        reply = await model.complete(first)
        if not reply.calls:
            return reply.text
        evidence = await self._read(peer, reply.calls)
        final = Request(
            **options,
            messages=(*first.messages, reply.message, *evidence),
            tools=first.tools,
            tool_choice="none",
        )
        return await model.generate(final)
