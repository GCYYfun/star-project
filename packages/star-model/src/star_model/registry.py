"""Explicit, instance-scoped provider selection. Sessions remain owned by the host."""

from dataclasses import dataclass, field

from .core import Model, Provider
from .decisions import DecisionProvider
from .runtime import Observer


@dataclass
class Registry:
    _language: dict[str, Provider] = field(default_factory=dict, init=False, repr=False)
    _decision: dict[str, DecisionProvider] = field(default_factory=dict, init=False, repr=False)

    def language(self, name: str, provider: Provider) -> None:
        if (
            not name.strip()
            or name in self._language
            or not callable(getattr(provider, "stream", None))
        ):
            raise ValueError("Invalid or duplicate language provider")
        self._language[name] = provider

    def decision(self, name: str, provider: DecisionProvider) -> None:
        if (
            not name.strip()
            or name in self._decision
            or not callable(getattr(provider, "decide", None))
        ):
            raise ValueError("Invalid or duplicate decision provider")
        self._decision[name] = provider

    def bind(
        self, language: str, *, decision: str | None = None, observe: Observer | None = None
    ) -> Model:
        return Model(
            provider=self._language[language],
            decisions=self._decision[decision] if decision is not None else None,
            name=language,
            decision_name=decision,
            observe=observe,
        )
