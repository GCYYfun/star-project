"""A language and decision API host, independent of Hub sessions and application actors."""

import asyncio
import logging
import math
import re
from contextlib import aclosing
from secrets import compare_digest

from aiohttp import web
from star_model import (
    ChoiceRequest,
    Model,
    ModelCatalog,
    ModelError,
    ModelRoute,
    Request,
    UnknownModel,
    wire,
)

from .formats import Chat, Gemini, Messages, Native, Responses, accounting, error_body
from .streams import STREAMS

_FORMATS = {
    "/star/v1/generate": Native,
    "/v1/chat/completions": Chat,
    "/v1/responses": Responses,
    "/v1/messages": Messages,
}
_DECIDE = "/star/v1/decide"
_GEMINI = "/v1beta/models/{model:[A-Za-z0-9._-]+}:{action:generateContent|streamGenerateContent}"
_KEYS = {Messages: "x-api-key", Gemini: "x-goog-api-key"}
_LOG = logging.getLogger(__name__)


def _log_failure(adapter: type, error: Exception):
    # A third-party provider may include request data in its exception.
    code = "upstream_timeout" if isinstance(error, TimeoutError) else str(error)
    if not re.fullmatch(
        r"upstream_http_[1-5][0-9]{2}|upstream_(?:timeout|unavailable|stream_error)"
        r"|invalid_upstream_response|model_refusal|incomplete_stream|empty_result",
        code,
    ):
        code = "provider_error"
    _LOG.warning("model request failed interface=%s reason=%s", adapter.__name__, code)


def _error(adapter: type, status: int) -> web.Response:
    return web.json_response(error_body(adapter, status), status=status)


async def _stream(
    request: web.Request, model: Model, prompt: Request, encoder, deadline: float
) -> web.StreamResponse:
    response = web.StreamResponse(
        headers={"Content-Type": "text/event-stream", "Cache-Control": "no-store"}
    )
    usage = None
    calls = ()
    try:
        async with asyncio.timeout_at(deadline), aclosing(model.chunks(prompt)) as source:
            async for chunk in source:
                if chunk.usage is not None:
                    usage = chunk.usage
                if chunk.calls:
                    calls = chunk.calls
                if chunk.text or chunk.calls:
                    if not response.prepared:
                        await response.prepare(request)
                        await response.write(encoder.start(text=bool(chunk.text), usage=usage))
                    if chunk.text:
                        await response.write(encoder.delta(chunk.text))
            await response.write(encoder.finish(usage, calls=calls))
    except (ModelError, TimeoutError) as error:
        if not response.prepared:
            raise
        _log_failure(type(encoder), error)
        try:
            async with asyncio.timeout(1):
                await response.write(encoder.error())
        except (TimeoutError, ConnectionError):
            response.force_close()
            return response
    await response.write_eof()
    return response


def _parse(request, adapter, raw):
    payload = adapter.model_validate_json(raw)
    if adapter is Gemini:
        streaming = request.match_info["action"] == "streamGenerateContent"
        if streaming and request.query.get("alt") != "sse":
            raise ValueError("Only SSE output is available")
        return payload, payload.normalize(request.match_info["model"]), streaming
    return payload, payload.normalize(), payload.stream


def model_app(
    model: Model | ModelCatalog, *, token: str, concurrency: int = 32, deadline: float = 90
) -> web.Application:
    if (
        not token.strip()
        or type(concurrency) is not int
        or concurrency < 1
        or not math.isfinite(deadline)
        or deadline <= 0
    ):
        raise ValueError("A token and positive capacity and deadline are required")
    capacity = asyncio.Semaphore(concurrency)

    catalog = model if isinstance(model, ModelCatalog) else None
    primary = model.default.model if isinstance(model, ModelCatalog) else model

    def authorized(request: web.Request, adapter: type) -> bool:
        bearer = request.headers.getall("Authorization", [])
        key = _KEYS.get(adapter)
        alternate = request.headers.getall(key, []) if key else []
        if len(bearer) + len(alternate) != 1:
            return False
        value, expected = (bearer[0], f"Bearer {token}") if bearer else (alternate[0], token)
        return compare_digest(value.encode(errors="surrogateescape"), expected.encode())

    async def models(request: web.Request):
        assert catalog is not None
        if not authorized(request, Chat):
            return _error(Chat, 401)

        def entry(route: ModelRoute):
            return {
                "id": route.name,
                "object": "model",
                "created": route.created,
                "owned_by": route.owner,
            }

        if name := request.match_info.get("name"):
            try:
                result = entry(catalog.resolve(name))
            except UnknownModel:
                return _error(Chat, 404)
        else:
            result = {"object": "list", "data": [entry(route) for route in catalog]}
        return web.json_response(result, headers={"Cache-Control": "no-store"})

    async def invoke(request: web.Request):
        deciding = request.path == _DECIDE
        adapter = (
            Gemini
            if "model" in request.match_info
            else Native
            if deciding
            else _FORMATS[request.path]
        )
        if not authorized(request, adapter):
            return _error(adapter, 401)
        if capacity.locked():
            return _error(adapter, 429)
        async with capacity:
            try:
                expires = asyncio.get_running_loop().time() + deadline
                async with asyncio.timeout_at(expires):
                    raw = await request.read()
                    # Reject ambiguous keys before a model validator can merge them.
                    wire.loads(raw)
                    if deciding:
                        choice = ChoiceRequest.model_validate_json(raw)
                        if primary.decisions is None:
                            return _error(adapter, 503)
                        result = await primary.decide(choice)
                        return web.json_response(result.model_dump(exclude_none=True))
                    payload, prompt, streaming = _parse(request, adapter, raw)
                    selected, prompt = catalog.select(prompt) if catalog else (primary, prompt)
                    if not streaming:
                        answer = await selected.complete(prompt)
                        return web.json_response(
                            {
                                **payload.render(answer.text, answer.calls),
                                **accounting(adapter, answer.usage),
                            }
                        )
                return await _stream(request, selected, prompt, STREAMS[adapter](payload), expires)
            except web.HTTPRequestEntityTooLarge:
                return _error(adapter, 413)
            except UnknownModel:
                return _error(adapter, 404)
            except ValueError:
                return _error(adapter, 400)
            except TimeoutError as error:
                _log_failure(adapter, error)
                return _error(adapter, 504)
            except ModelError as e:
                _log_failure(adapter, e)
                return _error(adapter, 504 if str(e) == "upstream_timeout" else 502)

    async def health(_):
        return web.json_response(
            {"ready": True, "language": True, "decision": primary.decisions is not None}
        )

    # Only the model endpoints opt into disconnection cancellation. They
    # own no world transactions and should promptly close paid upstream calls.
    app = web.Application(handler_args={"handler_cancellation": True})
    app.router.add_get("/healthz", health)
    if catalog:
        app.router.add_get("/v1/models", models)
        app.router.add_get("/v1/models/{name}", models)
    for path in (*_FORMATS, _GEMINI, _DECIDE):
        app.router.add_post(path, invoke)
    return app
