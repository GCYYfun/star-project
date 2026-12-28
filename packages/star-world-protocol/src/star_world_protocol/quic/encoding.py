"""One connection, one ALPN, one wire format. No implicit retry or transcoding."""

from dataclasses import dataclass
from enum import StrEnum

from ..interaction.codec import Packet, require
from . import json1, pb1
from .framing import INTERACTION, INTERACTION_PB1, OBSERVABILITY, OBSERVABILITY_PB1


class Encoding(StrEnum):
    JSON = "json1"
    PROTOBUF = "pb1"


@dataclass(frozen=True, slots=True)
class Binding:
    encoding: Encoding = Encoding.JSON
    observation: bool = False
    types: pb1.ProtobufTypes | None = None

    def __post_init__(self):
        object.__setattr__(self, "encoding", Encoding(self.encoding))
        require(
            self.types is None or (self.encoding is Encoding.PROTOBUF and not self.observation),
            "incompatible_binding",
        )

    @property
    def alpn(self):
        if self.observation:
            return OBSERVABILITY_PB1 if self.encoding is Encoding.PROTOBUF else OBSERVABILITY
        return INTERACTION_PB1 if self.encoding is Encoding.PROTOBUF else INTERACTION

    def _family(self, p: Packet):
        families = ("observe", "debug") if self.observation else ("system", "capability", "message")
        require(p.family in families, "invalid_family")

    def encode(self, p: Packet, *, request: Packet | None = None, spec=None) -> bytes:
        self._family(p)
        if self.encoding is Encoding.JSON:
            return json1.encode(p)
        return pb1.encode(
            p, request=request, observation=self.observation, spec=spec, types=self.types
        )

    def decode(self, raw: bytes, *, request: Packet | None = None) -> Packet:
        if self.encoding is Encoding.JSON:
            p = json1.decode(raw)
        else:
            p = pb1.decode(raw, request=request, observation=self.observation)
        self._family(p)
        return p

    def resolve(self, p: Packet, spec) -> Packet:
        return p if self.encoding is Encoding.JSON else pb1.resolve(p, spec, self.types)
