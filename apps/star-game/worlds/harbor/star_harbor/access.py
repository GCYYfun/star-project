"""Deployment policy. A credential never comes from an untrusted business field."""

import os
import tomllib
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field
from star_world_protocol import Credential

from .cast import ROLES, WORLD

INBOX = "inbox"
BUILT_INS = frozenset({*ROLES, WORLD, INBOX, "router", "hub", "collector"})


@dataclass(frozen=True)
class Member:
    owner: str
    channel: str
    role: str = "human"


class PeerConfig(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, frozen=True, hide_input_in_errors=True)
    identity: str = Field(min_length=1, max_length=96)
    token_env: str = Field(pattern=r"^[A-Z][A-Z_0-9]+$")
    role: Literal["agent", "human", "service", "world"]
    targets: list[str] = Field(min_length=1)
    channel: Literal["game", "link"] = "game"
    binding: Literal["ws", "quic"] = "ws"


@dataclass(frozen=True)
class Deployment:
    credentials: tuple[Credential, ...]
    members: dict[str, Member]
    quic: frozenset[str] = frozenset()


def deployment(path: Path | None):
    if path is None:
        return Deployment((), {})
    raw = tomllib.loads(path.read_text())
    if set(raw) != {"peer"} or not isinstance(raw["peer"], list):
        raise ValueError("接入配置应只包含 [[peer]]")
    credentials = []
    members = {}
    ids = set()
    quic = set()
    for item in raw["peer"]:
        spec = PeerConfig.model_validate(item)
        key = spec.identity
        if key in ids or key in BUILT_INS or key.startswith(("game.", "link.")):
            raise ValueError("接入身份重复或已保留")
        token = os.environ.get(spec.token_env)
        if (
            not token
            or not token.strip()
            or token in {os.getenv("OPENAI_API_KEY"), os.getenv("STAR_GATEWAY_TOKEN")}
            or spec.token_env in {"OPENAI_API_KEY", "STAR_GATEWAY_TOKEN"}
            or len(token) > 4096
        ):
            raise ValueError(f"请单独设置接入凭据 {spec.token_env}")
        if any(c.token == token for c in credentials):
            raise ValueError("每个外部身份须使用独立凭据")
        ids.add(key)
        if spec.binding == "quic":
            quic.add(key)
        credentials.append(Credential(key, token, frozenset(spec.targets)))
        if spec.role in ("human", "agent"):
            owner = sha256(("external:" + key).encode()).hexdigest()[:24]
            members[key] = Member(owner, spec.channel, spec.role)
    for item in credentials:
        if not item.targets.issubset(ids | BUILT_INS):
            raise ValueError("目标身份未登记")
        if any((item.identity in quic) != (dest in quic) for dest in item.targets & ids):
            raise ValueError("外部直连双方要使用同一 SWP 版本")
    return Deployment(tuple(credentials), members, frozenset(quic))
