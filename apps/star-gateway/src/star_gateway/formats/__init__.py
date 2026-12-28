"""HTTP protocol boundaries. The internal execution model is independent of input format."""

from .anthropic import Messages
from .base import Native
from .gemini import Gemini
from .openai import Chat, Responses

__all__ = ["Native", "Chat", "Responses", "Gemini", "Messages", "accounting", "error_body"]


_FAILURES = {
    # Public message, common error type, Gemini status.
    400: ("invalid_or_unsupported_request", "invalid_request_error", "INVALID_ARGUMENT"),
    401: ("unauthorized", "authentication_error", "UNAUTHENTICATED"),
    404: ("model_not_found", "not_found_error", "NOT_FOUND"),
    413: ("request_too_large", "request_too_large", "RESOURCE_EXHAUSTED"),
    429: ("gateway_busy", "rate_limit_error", "RESOURCE_EXHAUSTED"),
    503: ("unavailable", "server_error", "UNAVAILABLE"),
    504: ("model_timeout", "server_error", "DEADLINE_EXCEEDED"),
    502: ("model_failed", "server_error", "UNAVAILABLE"),
}


def error_body(adapter: type, status: int) -> dict:
    """Keep upstream diagnostics and user content out of all public errors."""
    message, kind, code = _FAILURES[status]
    if adapter is Native:
        return {"error": message}
    if adapter is Gemini:
        return {"error": {"code": status, "status": code, "message": message}}
    if adapter is Messages:
        if status == 502:
            kind = "api_error"
        return {"type": "error", "error": {"type": kind, "message": message}}
    return {"error": {"type": kind, "message": message}}


def accounting(adapter, usage) -> dict:
    """Preserve provider counts, including explicit zero. Never synthesize a total."""
    if usage is None:
        # The Messages reader accumulates deltas into this object. A missing
        # measurement remains absent, distinct from a reported count of zero.
        return {"usage": {}} if adapter is Messages else {}
    fields = usage.model_dump(exclude_none=True)
    if adapter is Gemini:
        names = {
            "input_tokens": "promptTokenCount",
            "output_tokens": "candidatesTokenCount",
            "total_tokens": "totalTokenCount",
        }
        return {"usageMetadata": {names[k]: v for k, v in fields.items()}}
    if adapter is Chat:
        names = {"input_tokens": "prompt_tokens", "output_tokens": "completion_tokens"}
        fields = {names.get(k, k): v for k, v in fields.items()}
    if adapter is Messages:
        fields.pop("total_tokens", None)
    return {"usage": fields}
