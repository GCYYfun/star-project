"""Role-specific connection factories for SWP Interaction. Roles confer no permissions."""

import ipaddress
import re
import sqlite3
from collections.abc import AsyncIterator, Iterable
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from pathlib import Path
from typing import ClassVar, Literal, Self, TypedDict, Unpack

from pydantic import BaseModel, ConfigDict, Field, model_validator

from . import quic, websocket
from .interaction.capabilities import Event, Tool
from .interaction.codec import SUBPROTOCOL
from .interaction.execution import Executor
from .interaction.peer import Interaction


class Endpoint(BaseModel):
    """Public location only. The client supplies credentials and its own CA trust."""

    model_config = ConfigDict(extra="forbid", strict=True, frozen=True, hide_input_in_errors=True)
    host: str
    port: int = Field(ge=1, le=65535)
    protocol: str
    path: str | None = None
    secure: bool = False

    @model_validator(mode="after")
    def validate_binding(self) -> Self:
        if ":" in self.host:
            ipaddress.IPv6Address(self.host)
            if "%" in self.host:
                raise ValueError("Scoped addresses are unsupported")
        elif not re.fullmatch(r"[a-zA-Z0-9.-]+", self.host):
            raise ValueError("Expected a host without credentials, path or port")
        if self.protocol == SUBPROTOCOL:
            if not self.path or not re.fullmatch(r"/[a-zA-Z0-9/_.~-]*", self.path):
                raise ValueError("Expected an absolute WebSocket path")
        elif self.protocol in (quic.INTERACTION, quic.INTERACTION_PB1):
            if self.path is not None or self.secure:
                raise ValueError("WebSocket settings on a QUIC endpoint")
        else:
            raise ValueError("Unsupported SWP interaction protocol")
        return self

    @property
    def binding(self) -> Literal["ws", "quic"]:
        return "ws" if self.protocol == SUBPROTOCOL else "quic"


class _Options(TypedDict, total=False):
    tools: Iterable[Tool]
    events: Iterable[Event]
    timeout: float
    db: sqlite3.Connection
    executor: Executor
    router: str
    max_pending: int
    max_handlers: int
    capability_watch: bool
    origin: str
    types: quic.ProtobufTypes
    membership: quic.Membership


@dataclass(frozen=True, slots=True, kw_only=True)
class _Client:
    endpoint: Endpoint
    identity: str
    token: str = field(repr=False)
    ca_file: Path | None = None
    role: ClassVar[str]

    def connect(self, **options: Unpack[_Options]) -> websocket.Client | quic.Client:
        """Create one fresh connection. Pass tools, events or an existing executor here."""
        address = self.endpoint
        if address.binding == "ws":
            if self.ca_file is not None or "membership" in options or "types" in options:
                raise ValueError("QUIC settings on a WebSocket connection")
            host = f"[{address.host}]" if ":" in address.host else address.host
            scheme = "wss" if address.secure else "ws"
            return websocket.Client(
                f"{scheme}://{host}:{address.port}{address.path}",
                identity=self.identity,
                token=self.token,
                **options,
            )
        if "origin" in options:
            raise ValueError("WebSocket origin on a QUIC connection")
        if "membership" in options and self.role != "world":
            raise ValueError("Only WorldClient manages membership")
        encoding = (
            quic.Encoding.JSON if address.protocol == quic.INTERACTION else quic.Encoding.PROTOBUF
        )
        return quic.Client(
            quic.Target(address.host, address.port, self.ca_file),
            identity=self.identity,
            token=self.token,
            role=self.role,
            encoding=encoding,
            **options,
        )


class _Participant(_Client):
    @asynccontextmanager
    async def in_world(self, world: str, **options: Unpack[_Options]) -> AsyncIterator[Interaction]:
        """Scope a connection to one World. Only SWP 0.4 defines system membership."""
        async with self.connect(**options) as peer:
            if not isinstance(peer, quic.Client):
                yield peer
                return
            await peer.join(world)
            failure = None
            try:
                yield peer
            except BaseException as exc:
                failure = exc
                raise
            finally:
                if not peer.closed:
                    try:
                        await peer.leave(world)
                    except Exception as exc:
                        # Losing the World during cleanup must not hide an unresolved action.
                        if failure is None:
                            raise
                        failure.add_note(f"SWP leave also failed ({type(exc).__name__})")


class HumanClient(_Participant):
    """Human-controlled peer. A UI/backend supplies the user's own credential."""

    role = "human"


class AgentClient(_Participant):
    """Autonomous peer. A single connection may both provide and invoke tools."""

    role = "agent"


class WorldClient(_Client):
    """Authoritative provider. Pass membership=quic.Membership(...) on QUIC."""

    role = "world"
