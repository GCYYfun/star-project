"""SWP JSON. Keep encoded transport data separate from application-specific payloads."""

import json
import math
import re
import time
from dataclasses import dataclass
from decimal import Decimal
from uuid import uuid4

SUBPROTOCOL = "swp.0.1.json"
WATCH_PROTOCOL = "swp.0.1.watch1.json"
WATCH_VERSION = "0.4+watch1"
MAX_BYTES = 1 << 20
SAFE = (1 << 53) - 1
TERMINAL = frozenset({"completed", "failed", "rejected", "cancelled"})
TEXT = {
    "type": "object",
    "properties": {"text": {"type": "string", "minLength": 1}},
    "required": ["text"],
    "additionalProperties": False,
}
DRAFT = "https://json-schema.org/draft/2020-12/schema"
type Object = dict[str, object]


class Invalid(ValueError):
    """A contract violation. Never echo a received credential or payload."""


def require(ok: object, reason="invalid_message"):
    if not ok:
        raise Invalid(reason)


def _pairs(pairs):
    value = {}
    for k, v in pairs:
        require(k not in value, "duplicate_key")
        value[k] = v
    return value


def _number(s):
    value = Decimal(s)
    require(
        value.is_finite() and (not value == value.to_integral_value() or abs(value) <= SAFE),
        "invalid_number",
    )
    n = float(value)
    require(math.isfinite(n), "invalid_number")
    return n


def _safe(value, depth=0):
    require(depth <= 64, "too_deep")
    if isinstance(value, dict):
        for k, v in value.items():
            require(type(k) is str)
            _safe(k, depth + 1)
            _safe(v, depth + 1)
    elif isinstance(value, list):
        for v in value:
            _safe(v, depth + 1)
    elif isinstance(value, str):
        value.encode("utf-8")
    elif type(value) is int:
        require(abs(value) <= SAFE, "invalid_integer")
    elif type(value) is float:
        require(
            math.isfinite(value) and (not value.is_integer() or abs(value) <= SAFE),
            "invalid_number",
        )
    else:
        require(value is None or type(value) is bool)


def loads(raw: str | bytes):
    try:
        if isinstance(raw, bytes):
            require(len(raw) <= MAX_BYTES, "message_too_large")
            raw = raw.decode()
        require(isinstance(raw, str) and len(raw.encode()) <= MAX_BYTES, "message_too_large")
        obj = json.loads(raw, object_pairs_hook=_pairs, parse_float=_number, parse_constant=_number)
        _safe(obj)
        require(isinstance(obj, dict))
        return obj
    except Invalid:
        raise
    except (ValueError, RecursionError, ArithmeticError, TypeError):
        raise Invalid("invalid_json") from None


def _normalized(obj):
    """Compare protocol values with numeric equality, preserving type and presence elsewhere."""
    if type(obj) is float and obj.is_integer():
        return int(obj)
    if isinstance(obj, dict):
        return {k: _normalized(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_normalized(v) for v in obj]
    return obj


def dumps(obj, *, canonical=False):
    try:
        _safe(obj)
        s = json.dumps(
            _normalized(obj) if canonical else obj,
            ensure_ascii=False,
            separators=(",", ":"),
            sort_keys=canonical,
            allow_nan=False,
        )
        require(len(s.encode()) <= MAX_BYTES, "message_too_large")
        return s
    except Invalid:
        raise
    except (ValueError, TypeError, RecursionError):
        raise Invalid("invalid_json") from None


def shape(obj, required="", optional=""):
    require(isinstance(obj, dict))
    keys = set(required.split())
    require(keys <= obj.keys() <= keys.union(optional.split()))


def strings(obj, fields):
    for k in fields.split():
        require(isinstance(obj[k], str) and obj[k])


def error_info(error):
    shape(error, "code message", "details")
    strings(error, "code message")
    require(isinstance(error.get("details", {}), dict))


def response(content):
    shape(content, "request_id", "output error")
    strings(content, "request_id")
    require(("output" in content) != ("error" in content))
    if "error" in content:
        error_info(content["error"])
    else:
        require(isinstance(content["output"], dict))


def selector(obj):
    shape(obj, "kind name revision", "direction")
    strings(obj, "name revision")
    if obj["kind"] == "tool":
        require("direction" not in obj)
    else:
        require(obj["kind"] == "event" and obj.get("direction") in ("emits", "accepts"))


def type_reference(schema):
    """Internal dictionary form of an explicit SWP ProtobufType. Never a JSON Schema."""
    if not isinstance(schema, dict) or schema.keys() != {"protobuf"}:
        return None
    ref = schema["protobuf"]
    shape(ref, "full_name descriptor_set_sha256")
    strings(ref, "full_name descriptor_set_sha256")
    require(
        len(ref["full_name"]) <= 512
        and re.fullmatch(r"[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*", ref["full_name"], re.ASCII),
        "invalid_type_name",
    )
    require(
        re.fullmatch(r"[0-9a-f]{64}", ref["descriptor_set_sha256"]), "invalid_descriptor_digest"
    )
    return ref


def schemas(spec):
    for schema in (
        spec.get("schema"),
        spec.get("input_schema"),
        spec.get("output_schema"),
        spec.get("update", {}).get("schema"),
    ):
        if schema is not None:
            yield schema


def contract(obj, kind, *, native=False):
    schema_keys = []
    if kind == "tool":
        shape(obj, "name revision description input_schema", "output_schema update")
        schema_keys = [obj["input_schema"]]
        if "output_schema" in obj:
            schema_keys.append(obj["output_schema"])
        if "update" in obj:
            update = obj["update"]
            shape(update, "mode", "schema")
            require(update["mode"] in ("delta", "snapshot"))
            if "schema" in update:
                schema_keys.append(update["schema"])
    else:
        shape(obj, "name revision description direction", "schema")
        require(obj["direction"] in ("emits", "accepts"))
        if "schema" in obj:
            schema_keys.append(obj["schema"])
    strings(obj, "name revision description")
    for schema in schema_keys:
        if native and type_reference(schema):
            continue
        require(
            isinstance(schema, dict)
            and schema.get("type") == "object"
            and schema.get("$schema", DRAFT) == DRAFT,
            "invalid_schema",
        )
    return (kind, obj["name"], obj["revision"], obj.get("direction"))


def watch_packet(p: "Packet") -> bool:
    if p.family != "capability":
        return False
    c = p.content
    return (
        p.verb == "changed"
        or c.get("method") in ("watch", "unwatch")
        or "watch_id" in c.get("output", {})
    )


def check_delta(c: dict, *, native: bool = False) -> None:
    shape(c, "watch_id base_version version added removed")
    strings(c, "watch_id")
    base, version = c["base_version"], c["version"]
    require(
        type(base) is int
        and type(version) is int
        and 0 <= base < version <= SAFE
        and version == base + 1,
        "invalid_version",
    )
    keys = check_catalog(c["added"], native=native)
    removed = c["removed"]
    shape(removed, "tools events")
    for kind in ("tool", "event"):
        refs = removed[kind + "s"]
        require(isinstance(refs, list))
        for ref in refs:
            shape(ref, "name revision" + (" direction" if kind == "event" else ""))
            selector({"kind": kind, **ref})
            key = kind, ref["name"], ref["revision"], ref.get("direction")
            require(key not in keys, "duplicate_capability")
            keys.add(key)
    require(keys, "empty_change")


def check_reply(method: str, args: dict, output: dict) -> None:
    if method in ("watch", "unwatch"):
        require(output.get("watch_id") == args["watch_id"], "watch_mismatch")
        require(("version" in output) == (method == "watch"), "mismatched_capability")
    else:
        require(
            "watch_id" not in output and ("contract" in output) == (method == "get"),
            "mismatched_capability",
        )


def capability(verb, c, *, native=False):
    if verb == "changed":
        check_delta(c, native=native)
        return
    if verb == "request":
        shape(c, "request_id method input")
        strings(c, "request_id")
        if c["method"] in ("watch", "unwatch"):
            shape(c["input"], "watch_id")
            strings(c["input"], "watch_id")
        elif c["method"] == "list":
            shape(c["input"])
        else:
            require(c["method"] == "get")
            selector(c["input"])
    else:
        require(verb == "response")
        response(c)
        if "output" not in c:
            return
        out = c["output"]
        if "watch_id" in out:
            strings(out, "watch_id")
            if "version" in out:
                shape(out, "watch_id version tools events")
                require(type(out["version"]) is int and out["version"] == 0, "invalid_version")
                check_catalog({"tools": out["tools"], "events": out["events"]}, native=native)
            else:
                shape(out, "watch_id")
        elif "contract" in out:
            shape(out, "contract", "descriptors" if native else "")
            item = out["contract"]
            require(isinstance(item, dict))
            contract(item, "event" if "direction" in item else "tool", native=native)
        else:
            check_catalog(out, native=native)


def check_catalog(out: dict, *, native: bool = False) -> set[tuple]:
    shape(out, "tools events")
    seen = set()
    for kind in ("tool", "event"):
        items = out[kind + "s"]
        require(isinstance(items, list))
        for item in items:
            key = contract(item, kind, native=native)
            require(key not in seen, "duplicate_capability")
            seen.add(key)
    return seen


def message(verb, c, *, explicit_revision=True, data_types=(dict,)):
    if verb == "action":
        shape(c, "action_id name revision intent params")
        strings(c, "action_id name revision intent")
        require(isinstance(c["params"], dict))
        return
    if verb == "outcome":
        shape(c, "outcome_id refs status sequence data")
        strings(c, "outcome_id status")
        require(isinstance(c["refs"], list) and len(c["refs"]) == 1)
        s = c["status"]
        n = c["sequence"]
        require(type(n) is int and 0 <= n <= SAFE)
        require(s in TERMINAL or s in ("accepted", "running"))
        if s in ("accepted", "rejected"):
            require(n == 0)
        if s not in ("running", "completed"):
            shape(c["data"], "text")
            strings(c["data"], "text")
    else:
        require(verb == "event")
        keys = "event_id name revision" if explicit_revision else "event_id name"
        shape(c, keys + " data", "refs")
        strings(c, keys)
    require(isinstance(c["data"], data_types))
    if "refs" in c:
        ids = c["refs"]
        require(isinstance(ids, list) and ids and all(isinstance(s, str) and s for s in ids))
        require(len(set(ids)) == len(ids))
        require(c[verb + "_id"] not in ids, "self_reference")


def system(verb, c):
    if verb == "request":
        shape(c, "request_id method input")
        strings(c, "request_id")
        require(c["method"] == "connect")
        shape(c["input"], "token")
        strings(c["input"], "token")
        require(len(c["input"]["token"]) <= 4096)
    elif verb == "response":
        response(c)
        if "output" in c:
            require(c["output"] == {"version": "0.1"})
    else:
        require(verb in ("route_error", "delivery_error"))
        route = verb == "route_error"
        shape(c, "related_envelope_id error" + (" delivery" if route else ""))
        strings(c, "related_envelope_id")
        if route:
            require(c["delivery"] == "not_forwarded")
        error_info(c["error"])


def uid():
    return uuid4().hex


@dataclass(frozen=True, slots=True)
class Packet:
    id: str
    sender: str
    recipient: str
    family: str
    verb: str
    content: dict
    timestamp: int | None = None

    @classmethod
    def create(cls, sender, recipient, family, verb, content):
        return cls(
            uid(),
            sender,
            recipient,
            family,
            verb,
            content,
            None if family in ("system", "observe", "debug") else time.time_ns() // 1_000_000,
        )

    @classmethod
    def read(cls, obj, *, check=True):
        shape(obj, "id sender recipient type payload", "timestamp")
        strings(obj, "id sender recipient type")
        inner = obj["payload"]
        shape(inner, "type content")
        strings(inner, "type")
        require(isinstance(inner["content"], dict))
        if "timestamp" in obj:
            require(not check or obj["type"] != "system")
            t = obj["timestamp"]
            require(type(t) is int and 0 <= t <= SAFE)
        if check:
            validate = {"system": system, "message": message, "capability": capability}.get(
                obj["type"]
            )
            require(validate)
            validate(inner["type"], inner["content"])
        return cls(
            obj["id"],
            obj["sender"],
            obj["recipient"],
            obj["type"],
            inner["type"],
            inner["content"],
            obj.get("timestamp"),
        )

    @classmethod
    def decode(cls, raw):
        return cls.read(loads(raw))

    def fields(self):
        obj = {
            "id": self.id,
            "sender": self.sender,
            "recipient": self.recipient,
            "type": self.family,
            "payload": {"type": self.verb, "content": self.content},
        }
        if self.timestamp is not None:
            obj["timestamp"] = self.timestamp
        return obj

    def encode(self):
        obj = self.fields()
        self.read(obj)
        return dumps(obj)
