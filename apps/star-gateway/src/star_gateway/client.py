"""Trusted, loopback-only client of the standalone Gateway's control listener."""

import re
from typing import Literal, Self

from aiohttp import ClientSession
from pydantic import BaseModel, ConfigDict, Field, model_validator
from star_world_protocol import Endpoint

type BindingName = Literal["ws", "quic"]


class BindingStatus(Endpoint):
    """The advertised endpoint and the availability of its provisionable services."""

    max_ttl: int
    ticket_ttl: int
    limit: int
    services: dict[str, bool]

    @property
    def endpoint(self) -> Endpoint:
        return Endpoint.model_validate(self.model_dump(include=set(Endpoint.model_fields)))


class GatewayStatus(BaseModel):
    model_config = ConfigDict(strict=True, frozen=True, extra="forbid", hide_input_in_errors=True)
    ready: bool
    bindings: dict[BindingName, BindingStatus]


class GatewayError(Exception):
    """A control-plane response. Connection failures are deliberately not retried."""

    def __init__(self, status: int, code: str):
        self.status = status
        self.code = code
        super().__init__(code)


class SessionInfo(BaseModel):
    model_config = ConfigDict(strict=True, frozen=True, extra="forbid", hide_input_in_errors=True)
    peer_id: str
    targets: tuple[str, ...]
    expires_at: int
    state: Literal["pending", "connected", "disconnected"]


class Admission(SessionInfo):
    """One-use credential. Only deliver it to its intended peer."""

    binding: BindingName
    endpoint: Endpoint
    ticket_expires_at: int
    token: str = Field(min_length=1, repr=False)

    @model_validator(mode="after")
    def check_ticket(self) -> Self:
        if self.binding != self.endpoint.binding or self.state != "pending":
            raise ValueError("Invalid session binding or state")
        if self.ticket_expires_at > self.expires_at:
            raise ValueError("Ticket outlives its session")
        return self


def _path(binding: BindingName, peer: str | None = None) -> str:
    if binding not in ("ws", "quic"):
        raise ValueError("Expected ws or quic")
    base = f"/{binding}/sessions"
    if peer is None:
        return base
    if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}", peer):
        raise ValueError("Invalid Gateway peer ID")
    return f"{base}/{peer}"


class GatewayClient:
    """An issuer owns the HTTP session and admin token. Peers need only the SWP SDK."""

    def __init__(self, session: ClientSession, port: int, *, token: str):
        if type(port) is not int or not 1 <= port <= 65535 or not token.strip():
            raise ValueError("Expected a local control port and administrator credential")
        self._base = f"http://127.0.0.1:{port}/gateway/v1"
        self._session = session
        self._token = token

    async def _request(self, method: str, path: str, *, body=None, expected=200) -> bytes:
        async with self._session.request(
            method,
            self._base + path,
            json=body,
            allow_redirects=False,
            timeout=10,
            headers={"Authorization": f"Bearer {self._token}"},
        ) as response:
            if response.status != expected:
                code = "unexpected_response"
                if response.content_type == "application/json":
                    data = await response.json()
                    if isinstance(data, dict) and isinstance(data.get("error"), dict):
                        code = data["error"].get("code", code)
                raise GatewayError(response.status, code)
            return await response.read()

    async def status(self) -> GatewayStatus:
        return GatewayStatus.model_validate_json(await self._request("GET", "/status"))

    async def issue(self, binding: BindingName, targets: list[str], *, ttl: int) -> Admission:
        raw = await self._request(
            "POST", _path(binding), body={"targets": targets, "ttl": ttl}, expected=201
        )
        return Admission.model_validate_json(raw)

    async def get(self, binding: BindingName, peer: str) -> SessionInfo:
        return SessionInfo.model_validate_json(await self._request("GET", _path(binding, peer)))

    async def renew(self, binding: BindingName, peer: str, *, ttl: int) -> SessionInfo:
        raw = await self._request("POST", _path(binding, peer) + "/renew", body={"ttl": ttl})
        return SessionInfo.model_validate_json(raw)

    async def reissue(self, binding: BindingName, peer: str) -> Admission:
        raw = await self._request("POST", _path(binding, peer) + "/tickets", expected=201)
        return Admission.model_validate_json(raw)

    async def revoke(self, binding: BindingName, peer: str) -> None:
        await self._request("DELETE", _path(binding, peer), expected=204)
