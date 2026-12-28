"""Call accounting shared by language and decision models. No provider-specific types."""

import asyncio
import logging
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from time import monotonic
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

_log = logging.getLogger(__name__)


class ModelError(Exception):
    """A safe error code, without upstream response bodies or request data."""


class Usage(BaseModel):
    model_config = ConfigDict(
        extra="forbid", frozen=True, strict=True, revalidate_instances="always"
    )
    input_tokens: int | None = Field(default=None, ge=0)
    output_tokens: int | None = Field(default=None, ge=0)
    total_tokens: int | None = Field(default=None, ge=0)

    @classmethod
    def reported(
        cls,
        values: dict | None,
        *,
        inputs="input_tokens",
        outputs="output_tokens",
        total="total_tokens",
    ):
        if not values or not any(k in values for k in (inputs, outputs, total)):
            return None
        return cls(
            input_tokens=values.get(inputs),
            output_tokens=values.get(outputs),
            total_tokens=values.get(total),
        )


type Domain = Literal["language", "decision"]
type Status = Literal["completed", "failed", "cancelled"]


@dataclass(frozen=True, slots=True)
class Report:
    domain: Domain
    provider: str
    status: Status
    elapsed: float
    usage: Usage | None


type Observer = Callable[[Report], None]


@dataclass(slots=True)
class Measurement:
    usage: Usage | None = None


@contextmanager
def measure(domain: Domain, provider: str, observer: Observer | None) -> Iterator[Measurement]:
    started = monotonic()
    state = Measurement()
    status: Status = "failed"
    try:
        yield state
        status = "completed"
    except (GeneratorExit, asyncio.CancelledError):
        status = "cancelled"
        raise
    except ModelError:
        raise
    except Exception:
        raise ModelError("provider_error") from None
    finally:
        if observer:
            report = Report(domain, provider, status, monotonic() - started, state.usage)
            try:
                observer(report)
            except Exception:
                _log.warning("Model observer failed")
