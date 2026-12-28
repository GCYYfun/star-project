"""Deployment aliases. The client chooses a public service, never a credential or URL."""

import re
import time
from collections.abc import Iterable, Iterator
from dataclasses import dataclass, field
from types import MappingProxyType

from .core import Model, Request


class UnknownModel(LookupError):
    """The requested public name is not available on this deployment."""


@dataclass(frozen=True, slots=True)
class ModelRoute:
    """One stable public name and its private upstream selection."""

    name: str
    model: Model = field(repr=False)
    target: str = field(default="default", repr=False)
    owner: str = "star"
    created: int = field(default_factory=lambda: int(time.time()))

    @staticmethod
    def check_name(name: str) -> None:
        if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}", name) or name == "default":
            raise ValueError("Invalid or reserved public model name")

    def __post_init__(self):
        self.check_name(self.name)
        if (
            not self.target.strip()
            or not self.owner.strip()
            or type(self.created) is not int
            or self.created < 0
        ):
            raise ValueError("Invalid model route")

    def prepare(self, request: Request) -> Request:
        return request.model_copy(update={"model": self.target})


class ModelCatalog:
    """Immutable for the lifetime of a deployment. Keep the original model observer and usage."""

    def __init__(self, entries: Iterable[ModelRoute], *, default: str):
        models: dict[str, ModelRoute] = {}
        for entry in entries:
            if entry.name in models:
                raise ValueError("Duplicate public model name")
            models[entry.name] = entry
        if default not in models:
            raise ValueError("No such default model")
        self._entries = MappingProxyType(models)
        self._default = models[default]

    @property
    def default(self) -> ModelRoute:
        return self._default

    def __iter__(self) -> Iterator[ModelRoute]:
        return iter(self._entries.values())

    def resolve(self, name: str) -> ModelRoute:
        if name == "default":
            return self._default
        try:
            return self._entries[name]
        except KeyError:
            raise UnknownModel("unknown_model") from None

    def select(self, request: Request) -> tuple[Model, Request]:
        route = self.resolve(request.model)
        return route.model, route.prepare(request)
