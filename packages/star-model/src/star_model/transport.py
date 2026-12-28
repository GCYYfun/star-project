"""HTTP plumbing only. Vendor adapters decide when a response is complete."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from aiohttp import ClientError, ClientResponse, ClientSession, ClientTimeout

from .objects import loads
from .runtime import ModelError

MAX_EVENT = 1 << 20


@asynccontextmanager
async def post(
    session: ClientSession, endpoint: str, headers: dict[str, str], body: dict, *, seconds=60
):
    try:
        async with session.post(
            endpoint,
            json=body,
            headers=headers,
            allow_redirects=False,
            read_bufsize=MAX_EVENT,
            timeout=ClientTimeout(total=seconds, sock_connect=8),
        ) as response:
            if response.status != 200:
                raise ModelError(f"upstream_http_{response.status}")
            yield response
    except TimeoutError:
        raise ModelError("upstream_timeout") from None
    except ClientError:
        raise ModelError("upstream_unavailable") from None
    except (ValueError, TypeError, KeyError, AttributeError, IndexError):
        raise ModelError("invalid_upstream_response") from None


async def read_body(response: ClientResponse) -> dict:
    raw = bytearray()
    async for chunk in response.content.iter_chunked(65536):
        if len(raw) + len(chunk) > MAX_EVENT:
            raise ModelError("upstream_response_too_large")
        raw.extend(chunk)
    return loads(bytes(raw))


async def data_lines(response: ClientResponse) -> AsyncIterator[bytes]:
    """SSE dispatch joins consecutive data fields and ignores event names and comments."""
    fields = []
    size = 0
    async for line in response.content:
        line = line.rstrip(b"\r\n")
        if not line:
            if fields:
                yield b"\n".join(fields)
                fields.clear()
                size = 0
        elif line.startswith(b"data:"):
            size += len(line)
            if size > MAX_EVENT:
                raise ModelError("upstream_event_too_large")
            fields.append(line[5:].removeprefix(b" "))
    if fields:
        raise ModelError("incomplete_stream")
