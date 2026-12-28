"""Versioned public tools. Management credentials never travel in SWP messages."""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator
from star_world_protocol import Operation, Payload, Receipt

type Scope = Literal["scene", "walk", "use"]
type Capability = Literal["scene", "speech", "direct"]
type Module = Annotated[str, Field(pattern=r"^[a-z][a-z0-9._-]{0,39}$")]
type Owner = Annotated[str, Field(pattern=r"^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$")]
type Clock = Annotated[int, Field(ge=0, le=2**53 - 1)]


class Record(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid", frozen=True, hide_input_in_errors=True)


class Policy(Record):
    owner_id: Owner
    scopes: list[Scope] = Field(min_length=1, max_length=3)
    modules: list[Capability] = Field(default_factory=lambda: ["scene"], min_length=1, max_length=3)

    @field_validator("modules")
    @classmethod
    def check_modules(cls, value: list[Capability]) -> list[Capability]:
        if len(set(value)) != len(value) or ("speech" in value and "scene" not in value):
            raise ValueError("Expected distinct modules, speech requires scene")
        return value

    @field_validator("scopes")
    @classmethod
    def check_scopes(cls, value):
        if len(value) != len(set(value)) or "scene" not in value:
            raise ValueError("Expected distinct scopes including scene")
        return value


class Register(Policy):
    name: str = Field(min_length=1, max_length=12)

    @field_validator("name")
    @classmethod
    def display_name(cls, name):
        if name != name.strip() or not name or not name.isprintable():
            raise ValueError("Invalid display name")
        return name


class Grant(Policy):
    generation: Clock


class Revoke(Record):
    generation: Clock


class Admit(Record):
    binding: Literal["ws", "json1", "pb1"]


class Attach(Payload):
    kind = "ac.attach.v1"
    profile: Literal["1"]
    modules: list[Module] = Field(min_length=1, max_length=32)
    required: list[Module] = Field(max_length=32)


class Renew(Payload):
    kind = "ac.renew.v1"
    epoch: Clock


class Detach(Payload):
    kind = "ac.detach.v1"
    epoch: Clock


class Lease(Record):
    epoch: Clock
    expires_at: Clock
    renew_at: Clock


class Activation(Lease):
    subject_id: str
    name: str
    enabled: list[str]
    missing: list[str]
    scopes: list[Scope]


ATTACH = Operation.of(Attach, Activation, "Activate the authorized AC on this connection.")
RENEW = Operation.of(Renew, Lease, "Extend the current AC control lease.")
DETACH = Operation.of(Detach, Receipt, "Release this AC control lease.")
OPERATIONS = (ATTACH, RENEW, DETACH)
