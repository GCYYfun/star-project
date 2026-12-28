"""The host perceives the domain. These records contain no world-specific knowledge."""

import json
import tomllib
from pathlib import Path
from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, JsonValue, model_validator


class Record(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, frozen=True, allow_inf_nan=False)


type Label = Annotated[str, Field(min_length=1, max_length=256)]
type Weight = Annotated[float, Field(ge=0, le=10)]
type Level = Annotated[float, Field(ge=0, le=1)]
type Source = Literal[
    "model", "policy", "urgent", "single", "cooldown", "budget", "uncertain", "unavailable"
]
type Result = Literal["completed", "rejected", "failed", "cancelled", "unknown", "expired"]


class Budget(Record):
    per_day: int = Field(default=12, ge=0)
    cooldown: float = Field(default=300, ge=0)
    timeout: float = Field(default=5, gt=0)
    min_confidence: Level = 0.55


class Profile(Record):
    identity: Label
    description: Label
    values: dict[Label, Weight]
    allow: frozenset[tuple[Label, Label, Label]]
    budget: Budget = Budget()
    replay_window: float = Field(default=55, ge=0)

    @classmethod
    def load(cls, path: Path) -> Self:
        """Read a declarative role. Never interpolate shell values or import handlers."""
        if path.suffix == ".toml":
            with path.open("rb") as stream:
                source = json.dumps(tomllib.load(stream), allow_nan=False)
        elif path.suffix == ".json":
            source = path.read_bytes()
        else:
            raise ValueError("use a TOML or JSON profile")
        return cls.model_validate_json(source)


class Invocation(Record):
    peer: Label
    name: Label
    revision: Label = "1"
    params: dict[str, JsonValue]

    @property
    def permission(self):
        return self.peer, self.name, self.revision


class Step(Record):
    key: Label
    label: Label


class Intention(Record):
    """A forecast. Only a separately authorized Invocation can be submitted."""

    key: Label
    label: Label
    done: int = Field(ge=0)
    total: int = Field(gt=0)
    next_steps: tuple[Step, ...] = Field(default=(), max_length=16)

    @model_validator(mode="after")
    def unfinished(self):
        if self.done >= self.total:
            raise ValueError("an intention needs outstanding work")
        return self


class Opportunity(Record):
    key: Label
    label: Label
    call: Invocation
    gains: dict[Label, Weight] = Field(min_length=1)
    cost: Weight = 0
    urgent: bool = False
    intention: Intention | None = None


class Observation(Record):
    summary: str = Field(min_length=1, max_length=1600)
    needs: dict[Label, Level]
    options: tuple[Opportunity, ...] = Field(max_length=128)

    @model_validator(mode="after")
    def unique_options(self):
        if len(self.options) != len({item.key for item in self.options}):
            raise ValueError("Duplicate choice identifier")
        return self


class Alternative(Record):
    key: str
    label: str
    goal: str
    score: float
    continuation: bool = False


class Turn(Record):
    ticket: str
    time: float
    summary: str
    alternatives: tuple[Alternative, ...]
    key: str
    label: str
    goal: str
    source: Source
    intention: Intention | None = None
    confidence: Level | None = None
    call: Invocation
    status: Result = "unknown"
    result: str = ""
