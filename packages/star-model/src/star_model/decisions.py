"""Finite choice is a separate capability. Never interpret arbitrary text as an action."""

from dataclasses import dataclass
from typing import Protocol

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

from .runtime import ModelError, Observer, Usage, measure


class ChoiceRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)
    text: str = Field(min_length=1)
    instructions: str = Field(min_length=1)
    choices: dict[str, str] = Field(min_length=2, max_length=255)

    @field_validator("choices")
    @classmethod
    def _nonempty(cls, options):
        if any(not key.strip() or not value.strip() for key, value in options.items()):
            raise ValueError("Choices must have identifiers and descriptions")
        return options


class Choice(BaseModel):
    model_config = ConfigDict(
        extra="forbid", frozen=True, strict=True, allow_inf_nan=False, revalidate_instances="always"
    )
    value: str = Field(min_length=1)
    confidence: float = Field(ge=0, le=1)
    usage: Usage | None = None


class DecisionProvider(Protocol):
    async def decide(self, request: ChoiceRequest) -> Choice: ...


@dataclass(frozen=True)
class DecisionModel:
    provider: DecisionProvider
    name: str | None = None
    observe: Observer | None = None

    async def decide(self, request: ChoiceRequest) -> Choice:
        with measure(
            "decision", self.name or type(self.provider).__name__, self.observe
        ) as attempt:
            # Snapshot the candidate set before any await. Neither caller nor
            # provider can authorize a new choice while a request is in flight.
            allowed = frozenset(request.choices)
            result = await self.provider.decide(request.model_copy(deep=True))
            if not isinstance(result, Choice):
                raise ModelError("invalid_choice")
            # A plugin can return an unchecked copy, including nested usage.
            try:
                result = Choice.model_validate(result)
            except ValidationError:
                raise ModelError("invalid_choice") from None
            if result.value not in allowed:
                raise ModelError("invalid_choice")
            attempt.usage = result.usage
            return result
