"""Optional typed contracts shared by providers and callers on both SWP bindings."""

import inspect
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, ValidationError

from .events import Kind, Payload
from .interaction.calls import ActionCall, RemoteError
from .interaction.capabilities import Event, Tool
from .interaction.codec import Invalid, Packet, contract, dumps, require
from .interaction.execution import Action, RejectAction
from .interaction.peer import Interaction

_kind = TypeAdapter(Kind)


def version(kind: str) -> tuple[str, str]:
    """Map the convenient local foo.v2 convention to SWP's independent fields."""
    key = _kind.validate_python(kind, strict=True)
    name, revision = key.rsplit(".v", 1)
    return name, revision


class Receipt(BaseModel):
    """Default SWP success payload when no other output schema is used."""

    model_config = ConfigDict(extra="forbid", strict=True, frozen=True)
    text: str = Field(min_length=1)


class ActionError(RemoteError):
    """Known non-success terminal. Distinct from a missing or ambiguous outcome."""

    def __init__(self, outcome: dict):
        super().__init__(outcome["data"]["text"])
        self.status: str = outcome["status"]
        self.action_id: str = outcome["refs"][0]
        self.outcome_id: str = outcome["outcome_id"]


def _read[T: BaseModel](model: type[T], data: dict) -> T:
    # Validate as JSON to preserve the wire representation of e.g. UUID and date.
    try:
        return model.model_validate_json(dumps(data), strict=True)
    except ValidationError:
        raise Invalid("typed_payload_mismatch") from None


def _write[T: BaseModel](model: type[T], value: T) -> dict:
    require(isinstance(value, model), "wrong_payload_type")
    return value.model_dump(mode="json", by_alias=True)


@dataclass(frozen=True, slots=True)
class Operation[I: BaseModel, O: BaseModel]:
    """One named revision. The wire name need not follow the local Payload convention."""

    name: str
    revision: str
    description: str
    request: type[I]
    response: type[O]

    def __post_init__(self):
        contract(self.spec(), "tool")

    @classmethod
    def of[A: Payload, B: BaseModel](
        cls, request: type[A], response: type[B], description: str
    ) -> "Operation[A, B]":
        return cls(*version(request.kind), description, request, response)

    def spec(self) -> dict:
        return {
            "name": self.name,
            "revision": self.revision,
            "description": self.description,
            "input_schema": self.request.model_json_schema(mode="validation"),
            "output_schema": self.response.model_json_schema(mode="serialization"),
        }

    def bind(
        self, handler: Callable[[Action, I], O | Awaitable[O]], *, atomic: bool = False
    ) -> Tool:
        if atomic and inspect.iscoroutinefunction(handler):
            raise TypeError("atomic handlers must be synchronous")

        async def finish(pending: Awaitable[O]) -> dict:
            return _write(self.response, await pending)

        def execute(ctx: Action, params: dict):
            try:
                request = _read(self.request, params)
            except Invalid:
                raise RejectAction("Invalid request.") from None
            answer = handler(ctx, request)
            if inspect.isawaitable(answer):
                if atomic:
                    if inspect.iscoroutine(answer):
                        answer.close()
                    raise TypeError("atomic handlers must be synchronous")
                return finish(answer)
            return _write(self.response, answer)

        return Tool(self.spec(), execute, atomic)

    async def start(
        self,
        peer: Interaction,
        recipient: str,
        request: I,
        *,
        intent: str,
        action_id: str | None = None,
    ) -> ActionCall:
        return await peer.start_action(
            recipient,
            self.name,
            self.revision,
            intent,
            _write(self.request, request),
            action_id=action_id,
        )

    def decode(self, outcome: dict) -> O:
        if outcome["status"] != "completed":
            require(outcome["status"] in ("rejected", "cancelled", "failed"), "not_terminal")
            raise ActionError(outcome)
        return _read(self.response, outcome["data"])

    async def invoke(
        self,
        peer: Interaction,
        recipient: str,
        request: I,
        *,
        intent: str,
        action_id: str | None = None,
    ) -> O:
        call = await self.start(peer, recipient, request, intent=intent, action_id=action_id)
        return self.decode(await call.result())


@dataclass(frozen=True, slots=True)
class Topic[T: BaseModel]:
    """Declare either side of an event and decode only the declared revision."""

    name: str
    revision: str
    description: str
    body: type[T]

    def __post_init__(self):
        contract(self.spec("emits"), "event")

    @classmethod
    def of[A: Payload](cls, body: type[A], description: str) -> "Topic[A]":
        return cls(*version(body.kind), description, body)

    def spec(self, direction: Literal["accepts", "emits"]) -> dict:
        return {
            "name": self.name,
            "revision": self.revision,
            "description": self.description,
            "direction": direction,
            "schema": self.body.model_json_schema(),
        }

    def emits(self) -> Event:
        return Event(self.spec("emits"))

    def accepts(self, handle: Callable[[Packet, T], None | Awaitable[None]] | None = None) -> Event:
        if handle is None:
            return Event(self.spec("accepts"))
        return Event(self.spec("accepts"), lambda p: handle(p, self.decode(p)))

    def decode(self, packet: Packet) -> T:
        data = packet.content
        require(
            (packet.family, packet.verb, data.get("name"), data.get("revision"))
            == ("message", "event", self.name, self.revision),
            "wrong_event",
        )
        return _read(self.body, data["data"])

    async def emit(
        self,
        peer: Interaction,
        recipient: str,
        value: T,
        *,
        refs: list[str] | None = None,
        event_id: str | None = None,
    ) -> Packet:
        return await peer.emit_event(
            recipient,
            self.name,
            self.revision,
            _write(self.body, value),
            refs=refs,
            event_id=event_id,
        )
