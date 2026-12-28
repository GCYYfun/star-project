"""Validate deployment topology before accessing secrets, creating TLS files or listening."""

from collections.abc import Iterator
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field
from star_model import ModelRoute, OpenAIResponses

from .deployment import Published

type Port = Annotated[int, Field(ge=0, le=65535)]
type Name = Annotated[str, Field(min_length=1)]


class Config(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid", hide_input_in_errors=True)


class Peer(Config):
    identity: Name
    token_env: Name
    binding: Literal["ws", "quic"]
    targets: list[Name]
    accepts_dynamic: bool = False


class Control(Config):
    port: Port
    limit: int = Field(default=128, ge=1, le=10_000)
    max_ttl: int = Field(default=3600, ge=1, le=86400)
    ticket_ttl: int = Field(default=30, ge=1, le=300)


class Observer(Config):
    identity: Name
    token_env: Name
    write: list[Name] = Field(default_factory=list)
    read: list[Name] = Field(default_factory=list)
    runtimes: list[Name] = Field(default_factory=list)
    snapshots: list[Name] = Field(default_factory=list)


class Settings(Config):
    http: Port | None = None
    websocket: Port | None = None
    websocket_origins: list[Name] = Field(default_factory=list)
    control: Control | None = None
    interaction: Port | None = None
    observation: Port | None = None
    interaction_encoding: Literal["json1", "pb1"] = "json1"
    observation_encoding: Literal["json1", "pb1"] = "json1"
    provider: Literal["echo", "openai"] | None = None
    model: list[Published] = Field(default_factory=list)
    default_model: Name | None = None
    concurrency: int = Field(default=32, gt=0)
    peer: list[Peer] = Field(default_factory=list)
    observer: list[Observer] = Field(default_factory=list)

    def interactions(self) -> Iterator[tuple[str, int, list[Peer]]]:
        for name, port in (("ws", self.websocket), ("quic", self.interaction)):
            entries = [peer for peer in self.peer if peer.binding == name]
            if port is None and not entries:
                continue
            if port is None or not entries:
                raise ValueError(f"Configure both {name} and its credentials")
            yield name, port, entries

    def check(self) -> None:
        """Check the current settings, including any changes since parsing TOML."""
        self._check_listeners()
        self._check_models()
        self._check_routes()
        self._check_observers()
        self._check_credential_sources()

    def _check_listeners(self):
        if self.websocket_origins and self.websocket is None:
            raise ValueError("Origin policy requires a WebSocket listener")
        if "*" in self.websocket_origins:
            raise ValueError("List explicit WebSocket origins")
        if any(p.accepts_dynamic for p in self.peer) != (self.control is not None):
            raise ValueError("Configure control and at least one service with accepts_dynamic")

        tcp = [self.http, self.websocket, self.control.port if self.control else None]
        udp = [self.interaction, self.observation]
        if all(port is None for port in tcp + udp):
            raise ValueError("No gateway listeners configured")
        for transport, ports in (("TCP", tcp), ("UDP", udp)):
            fixed = [port for port in ports if port]
            if len(set(fixed)) != len(fixed):
                raise ValueError(f"Duplicate {transport} listener port")

    def publications(self) -> list[Published]:
        """Normalize the short form once for both preflight and deployment."""
        if self.provider == "openai":
            return [Published(name=OpenAIResponses.default_model, provider="openai")]
        return self.model

    def _check_models(self):
        if self.model and self.provider is not None:
            raise ValueError("Use provider or [[model]]")
        if self.http is None and (self.model or self.provider or self.default_model):
            raise ValueError("Model settings require an HTTP listener")

        names = [model.name for model in self.publications()]
        for name in names:
            ModelRoute.check_name(name)
        if len(set(names)) != len(names):
            raise ValueError("Duplicate public model name")
        if len(names) > 1 and not self.default_model:
            raise ValueError("Select default_model when publishing multiple models")
        if self.default_model is not None and self.default_model not in names:
            raise ValueError("No such default model")

    def _check_routes(self):
        for binding, _, peers in self.interactions():
            targets = {item.identity: set(item.targets) for item in peers}
            if "router" in targets or len(targets) != len(peers):
                raise ValueError(f"Reserved or duplicate peer in {binding}")
            for source, destinations in targets.items():
                for target in destinations:
                    if target not in targets:
                        raise ValueError(f"Unknown target {target} in {binding}")
                    if source not in targets[target]:
                        raise ValueError(f"Missing reverse route {target} to {source} in {binding}")

    def _check_observers(self):
        if self.observer and self.observation is None:
            raise ValueError("Configure an observation listener for observer credentials")
        if self.observation is not None and not self.observer:
            raise ValueError("Configure observer credentials")
        identities = {"collector"}
        owners: set[str] = set()
        for observer in self.observer:
            if observer.identity in identities:
                raise ValueError("Reserved or duplicate observer identity")
            identities.add(observer.identity)
            claims = set(observer.write) | set(observer.runtimes)
            if claims & owners:
                raise ValueError("Each observation source must have one owner")
            owners.update(claims)

    def _check_credential_sources(self):
        # Shared upstream accounts are allowed. Each inbound credential has one purpose.
        used = {"STAR_GATEWAY_TOKEN", "STAR_GATEWAY_ADMIN_TOKEN", "OPENAI_API_KEY"}
        used.update(route.token_env for route in self.model if route.token_env)
        for principal in [*self.peer, *self.observer]:
            if principal.token_env in used:
                raise ValueError("Each peer or observer needs an independent credential source")
            used.add(principal.token_env)
