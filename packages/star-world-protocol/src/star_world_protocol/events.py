"""Typed application data and local journal entries. Only Packet goes on the SWP wire."""

from typing import Annotated, ClassVar, Literal, Self
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field, JsonValue

Identity = Annotated[str, Field(pattern=r"^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$")]
EventId = Annotated[str, Field(pattern=r"^[a-zA-Z0-9_-]{1,96}$")]
Kind = Annotated[str, Field(pattern=r"^[a-z][a-z0-9_.-]*\.v[1-9][0-9]*$", max_length=128)]


class Payload(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, frozen=True, allow_inf_nan=False)
    kind: ClassVar[str]


class Envelope(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, frozen=True, allow_inf_nan=False)
    version: Literal[1]
    id: EventId
    sender: Identity
    to: Identity
    kind: Kind
    data: dict[str, JsonValue]
    reply_to: EventId | None = None

    @classmethod
    def create(cls, sender: str, to: str, body: Payload, *, reply_to: str | None = None) -> Self:
        return cls(
            version=1,
            id=uuid4().hex,
            sender=sender,
            to=to,
            kind=body.kind,
            data=body.model_dump(mode="json"),
            reply_to=reply_to,
        )

    def decode[T: Payload](self, schema: type[T]) -> T:
        if self.kind != schema.kind:
            raise ValueError(f"Expected {schema.kind}, received {self.kind}")
        return schema.model_validate(self.data)
