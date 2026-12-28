"""Local administration and credential exchange. No bearer secrets in URLs or logs."""

import asyncio
import json
import secrets
from collections.abc import Mapping

from aiohttp import web
from pydantic import BaseModel

from ..sessions import AdmissionError
from .authority import Authority, Denied
from .contracts import Admit, Grant, Register, Revoke

_STATUS = {
    "invalid_controller": 401,
    "wrong_owner": 403,
    "scope_forbidden": 403,
    "unknown_character": 404,
    "stale_generation": 409,
    "controller_busy": 409,
    "session_limit": 429,
}


def _pairs(pairs):
    value = dict(pairs)
    if len(value) != len(pairs):
        raise ValueError("duplicate_field")
    return value


async def _body[T: BaseModel](request: web.Request, model: type[T]) -> T:
    if request.content_type != "application/json":
        raise Denied("expected_json")
    async with asyncio.timeout(5):
        data = await request.read()
    try:
        return model.model_validate(json.loads(data.decode(), object_pairs_hook=_pairs))
    except (ValueError, RecursionError):
        raise Denied("invalid_request") from None


def _bearer(request: web.Request) -> str:
    values = request.headers.getall("Authorization", [])
    if len(values) == 1 and values[0].startswith("Bearer ") and values[0].isascii():
        return values[0][7:]
    return ""


def validate_admin(admin: str):
    if not admin.isascii() or not admin.isprintable() or len(admin) < 24 or " " in admin:
        raise ValueError("Set a dedicated STAR_DIRECTORY_ADMIN_TOKEN (at least 24 characters)")


def application(authority: Authority, endpoints: Mapping[str, dict], admin: str):
    validate_admin(admin)

    async def sessions(request):
        spec = await _body(request, Admit)
        ticket = await authority.admit(_bearer(request), spec.binding)
        return web.json_response(
            {
                "peer_id": ticket.session.peer_id,
                "endpoint": endpoints[spec.binding],
                "binding": "ws" if spec.binding == "ws" else "quic",
                "services": {name: name for name in ticket.session.targets},
                "profile": "1",
                "expires_at": ticket.session.expires_at,
                "ticket_expires_at": ticket.ticket_expires_at,
                "token": ticket.token,
            },
            status=201,
        )

    async def register(request):
        return web.json_response(authority.register(await _body(request, Register)), status=201)

    async def describe(request):
        return web.json_response(authority.describe(request.match_info["subject"]))

    async def grant(request):
        spec = await _body(request, Grant)
        return web.json_response(await authority.authorize(request.match_info["subject"], spec))

    async def revoke(request):
        spec = await _body(request, Revoke)
        return web.json_response(await authority.authorize(request.match_info["subject"], spec))

    @web.middleware
    async def guard(request, handler):
        def error(code, status):
            return web.json_response({"error": {"code": code}}, status=status)

        try:
            if "Origin" in request.headers:
                result = error("forbidden_origin", 403)
            elif request.match_info.handler is not sessions and not secrets.compare_digest(
                _bearer(request), admin
            ):
                result = error("unauthorized", 401)
            else:
                result = await handler(request)
        except (Denied, AdmissionError) as exc:
            result = error(str(exc), _STATUS.get(str(exc), 400))
        except web.HTTPRequestEntityTooLarge:
            result = error("request_too_large", 413)
        except TimeoutError:
            result = error("request_timeout", 408)
        result.headers["Cache-Control"] = "no-store"
        return result

    app = web.Application(middlewares=[guard], client_max_size=8192)
    root = "/directory/v1/characters"
    app.router.add_post(root, register)
    app.router.add_get(root + "/{subject}", describe)
    app.router.add_put(root + "/{subject}/controller", grant)
    app.router.add_post(root + "/{subject}/revoke", revoke)
    app.router.add_post("/directory/v1/sessions", sessions)
    return app
