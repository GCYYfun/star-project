"""WS binding. One ordered command stream, independent of incoming deliveries."""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, TypeAdapter

from ..events import Envelope, EventId, Identity


class Frame(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, frozen=True)


class Connect(Frame):
    op: Literal["connect"] = "connect"
    token: str = Field(min_length=1, max_length=512)


class Ready(Frame):
    op: Literal["ready"] = "ready"
    identity: Identity


class Submit(Frame):
    op: Literal["submit"] = "submit"
    event: Envelope


class Ack(Frame):
    op: Literal["ack"] = "ack"
    sender: Identity
    id: EventId


class Delivery(Frame):
    op: Literal["delivery"] = "delivery"
    event: Envelope


class Receipt(Frame):
    op: Literal["receipt"] = "receipt"
    id: EventId


class Error(Frame):
    op: Literal["error"] = "error"
    reason: str


command = TypeAdapter(Annotated[Submit | Ack, Field(discriminator="op")])
response = TypeAdapter(Annotated[Ready | Delivery | Receipt | Error, Field(discriminator="op")])
