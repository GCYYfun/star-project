"""One JSON policy for HTTP bodies, SSE data and embedded function arguments."""

import json


def _unique(pairs):
    data = {}
    for key, value in pairs:
        if key in data:
            raise ValueError("duplicate key")
        data[key] = value
    return data


def loads(raw: bytes | str) -> dict:
    try:
        text = raw.decode("utf-8") if isinstance(raw, bytes) else raw
        obj = json.loads(text, object_pairs_hook=_unique)
        if not isinstance(obj, dict):
            raise ValueError("expected object")
        # Reject isolated surrogates and huge exponents that became infinity.
        json.dumps(obj, ensure_ascii=False, allow_nan=False).encode("utf-8")
        return obj
    except (ValueError, OverflowError, RecursionError):
        raise ValueError("invalid JSON object") from None
