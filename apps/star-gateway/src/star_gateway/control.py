"""Loopback HTTP administration for trusted issuers, separate from model credentials."""

import asyncio
from dataclasses import asdict, dataclass
from secrets import compare_digest
from typing import Annotated

from aiohttp import web
from pydantic import BaseModel, ConfigDict, Field
from star_model import wire
from star_world_protocol import SUBPROTOCOL, Endpoint

from .sessions import AdmissionError, SessionHub, Ticket

_STATUS = {
    "target_not_allowed": 403,
    "session_not_found": 404,
    "already_connected": 409,
    "identity_conflict": 409,
    "session_limit": 429,
}


class Renewal(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, hide_input_in_errors=True)
    ttl: int = Field(gt=0)


class Issue(Renewal):
    targets: list[Annotated[str, Field(min_length=1)]] = Field(min_length=1, max_length=256)


@dataclass(frozen=True, slots=True)
class Binding:
    hub: SessionHub
    port: int
    protocol: str

    def endpoint(self):
        address = Endpoint(
            host="127.0.0.1",
            port=self.port,
            protocol=self.protocol,
            path="/swp" if self.protocol == SUBPROTOCOL else None,
        )
        return address.model_dump(exclude_defaults=True)

    def describe(self):
        online = self.hub.router.connected
        return {
            **self.endpoint(),
            "max_ttl": self.hub.max_ttl,
            "ticket_ttl": self.hub.ticket_ttl,
            "limit": self.hub.limit,
            "services": {name: name in online for name in sorted(self.hub.services)},
        }


def _error(code: str, status: int):
    return web.json_response({"error": {"code": code}}, status=status)


async def _read[T: BaseModel](request: web.Request, schema: type[T]) -> T:
    if request.content_type != "application/json":
        raise AdmissionError("expected_json")
    async with asyncio.timeout(5):
        body = await request.read()
    try:
        return schema.model_validate(wire.loads(body))
    except ValueError:
        raise AdmissionError("invalid_request") from None


def control_app(bindings: dict[str, Binding], *, token: str) -> web.Application:
    if not token.strip():
        raise ValueError("A control token is required")

    @web.middleware
    async def guard(request, handler):
        credentials = request.headers.getall("Authorization", [])
        if "Origin" in request.headers:
            return _error("forbidden_origin", 403)
        if len(credentials) != 1 or not compare_digest(
            credentials[0].encode(errors="surrogateescape"), f"Bearer {token}".encode()
        ):
            return _error("unauthorized", 401)
        try:
            result = await handler(request)
        except AdmissionError as exc:
            code = str(exc)
            result = _error(code, _STATUS.get(code, 400))
        except web.HTTPRequestEntityTooLarge:
            result = _error("request_too_large", 413)
        except TimeoutError:
            result = _error("request_timeout", 408)
        result.headers["Cache-Control"] = "no-store"
        return result

    def binding(request: web.Request) -> Binding:
        item = bindings.get(request.match_info["binding"])
        if item is None:
            raise AdmissionError("binding_unavailable")
        return item

    def issued(request: web.Request, ticket: Ticket):
        return web.json_response(
            {
                **asdict(ticket.session),
                "binding": request.match_info["binding"],
                "endpoint": binding(request).endpoint(),
                "ticket_expires_at": ticket.ticket_expires_at,
                "token": ticket.token,
            },
            status=201,
        )

    async def status(_):
        return web.json_response(
            {"ready": True, "bindings": {key: item.describe() for key, item in bindings.items()}}
        )

    async def issue(request):
        spec = await _read(request, Issue)
        return issued(request, binding(request).hub.issue(spec.targets, ttl=spec.ttl))

    async def inspect(request):
        return web.json_response(asdict(binding(request).hub.get(request.match_info["peer"])))

    async def reissue(request):
        return issued(request, binding(request).hub.reissue(request.match_info["peer"]))

    async def renew(request):
        spec = await _read(request, Renewal)
        session = binding(request).hub.renew(request.match_info["peer"], ttl=spec.ttl)
        return web.json_response(asdict(session))

    async def revoke(request):
        await binding(request).hub.revoke(request.match_info["peer"])
        return web.Response(status=204)

    app = web.Application(middlewares=[guard], client_max_size=16 * 1024)
    sessions = "/gateway/v1/{binding}/sessions"
    app.router.add_get("/gateway/v1/status", status)
    app.router.add_post(sessions, issue)
    app.router.add_get(sessions + "/{peer}", inspect)
    app.router.add_post(sessions + "/{peer}/tickets", reissue)
    app.router.add_post(sessions + "/{peer}/renew", renew)
    app.router.add_delete(sessions + "/{peer}", revoke)
    return app
