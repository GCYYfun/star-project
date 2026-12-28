"""SWP 0.4 pb1. Decode protocol messages before resolving business representations.

A Router inspects headers but forwards the original payload. Only the destination
may project a business message to a logical object, using its pinned contract.
"""

from dataclasses import replace

from ...interaction.codec import Invalid, Packet, require, type_reference
from .layouts import INTERACTION, METHODS, NOTICES, OBSERVATION
from .types import ProtobufTypes
from .values import TEXT
from .wire import Budget, Codec


class _Opaque(bytes):
    """Defer decoding without granting the payload a second field budget."""

    def __new__(cls, value: bytes, fields_left: int):
        raw = super().__new__(cls, value)
        raw.fields_left = fields_left
        return raw


def _payload(p: Packet, request: Packet | None) -> tuple[str, Codec] | None:
    if p.verb == "request":
        method = p.content["method"]
        # The authentication operations share field numbers in different ALPNs.
        # Reject the wrong profile before treating input as an optional extension.
        if method in ("connect", "authenticate"):
            require(p.family == ("system" if method == "connect" else "observe"), "wrong_protocol")
        pair = METHODS.get((p.family, method))
        # An unknown public method still has an authenticated, correlatable
        # request. Keep Data.protobuf opaque until the recipient rejects it.
        return ("input", pair[0]) if pair else None
    if p.verb == "response" and "output" in p.content:
        require(
            request is not None
            and request.verb == "request"
            and (p.family, p.sender, p.recipient, p.content["request_id"])
            == (request.family, request.recipient, request.sender, request.content["request_id"]),
            "response_mismatch",
        )
        pair = METHODS.get((p.family, request.content["method"]))
        require(pair, "unsupported_operation")
        return "output", pair[1]
    if p.verb == "notice":
        layout = NOTICES.get((p.family, p.content["event"]))
        require(layout, "unknown_event")
        return "data", layout
    return None


def _default_text(p: Packet, spec: dict) -> bool:
    if p.verb == "action":
        return False
    if p.verb == "event":
        return "schema" not in spec
    match p.content["status"]:
        case "completed":
            return "output_schema" not in spec
        case "running":
            return "schema" not in spec.get("update", {})
        case _:
            return True


def _fixed_status(p: Packet) -> bool:
    return p.verb == "outcome" and p.content["status"] not in ("running", "completed")


def _text(raw: bytes, budget: Budget):
    result = TEXT.read(raw, budget, 1)
    require(result["text"], "empty_text")
    return result


def _type(p: Packet, spec: dict):
    if p.verb == "action":
        return type_reference(spec.get("input_schema"))
    if p.verb == "event":
        return type_reference(spec.get("schema"))
    if p.content["status"] == "completed":
        return type_reference(spec.get("output_schema"))
    if p.content["status"] == "running":
        return type_reference(spec.get("update", {}).get("schema"))
    return None


def resolve(p: Packet, spec: dict, types: ProtobufTypes | None = None) -> Packet:
    """Use only after envelope validation, before dispatch to an application."""
    if _fixed_status(p):
        return p
    key = "params" if p.verb == "action" else "data"
    value = p.content[key]
    budget = Budget(value.fields_left) if isinstance(value, _Opaque) else Budget()
    if _default_text(p, spec):
        require(isinstance(value, bytes), "expected_protobuf")
        return replace(p, content={**p.content, key: _text(value, budget)})
    if ref := _type(p, spec):
        require(types is not None, "missing_descriptor")
        require(isinstance(value, bytes), "expected_protobuf")
        return replace(p, content={**p.content, key: types.unpack(ref, value, budget=budget)})
    require(isinstance(value, dict), "expected_value")
    return p


def encode(
    p: Packet,
    *,
    request: Packet | None = None,
    observation=False,
    spec=None,
    types: ProtobufTypes | None = None,
) -> bytes:
    try:
        root = OBSERVATION if observation else INTERACTION
        content = p.content.copy()
        if p.family == "message":
            content.pop("revision", None)
            key = "params" if p.verb == "action" else "data"
            value = content[key]
            if _default_text(p, spec or {}):
                require(isinstance(value, dict) and value.get("text"), "empty_text")
                content[key] = {"protobuf": TEXT.pack(value)}
            elif ref := _type(p, spec or {}):
                require(types is not None, "missing_descriptor")
                content[key] = {"protobuf": types.pack(ref, value)}
            else:
                content[key] = {"value": value}
        elif rule := _payload(p, request):
            key, codec = rule
            content[key] = {"protobuf": codec.pack(content[key])}
        elif p.verb == "request":
            require(isinstance(content["input"], bytes), "opaque_method_input")
            content["input"] = {"protobuf": content["input"]}
        body = {
            "id": p.id,
            "sender": p.sender,
            "recipient": p.recipient,
            p.family: {p.verb: content},
        }
        if p.timestamp is not None:
            body["timestamp"] = p.timestamp
        return root.pack(body)
    except (KeyError, TypeError, RecursionError, OverflowError):
        raise Invalid("invalid_protobuf") from None


def decode(raw: bytes, *, request: Packet | None = None, observation=False) -> Packet:
    """Read one entire frame. No guessing between Interaction and Observability."""
    try:
        budget = Budget()
        root = OBSERVATION if observation else INTERACTION
        fields = root.read(raw, budget, 0)
        family = next(
            key for key in fields if key not in ("id", "sender", "recipient", "timestamp")
        )
        verb, content = next(iter(fields.pop(family).items()))
        p = Packet.read(
            {**fields, "type": family, "payload": {"type": verb, "content": content}}, check=False
        )
        if family == "message":
            key = "params" if verb == "action" else "data"
            data = content[key]
            if _fixed_status(p):
                require("protobuf" in data, "expected_protobuf")
                content[key] = _text(data["protobuf"], budget)
            else:
                # Data.value is a typed tree. Opaque bytes stay bytes until resolution.
                if "protobuf" in data:
                    content[key] = _Opaque(data["protobuf"], budget.fields)
                else:
                    content[key] = data["value"]
        elif rule := _payload(p, request):
            key, codec = rule
            require("protobuf" in content[key], "expected_protobuf")
            content[key] = codec.read(content[key]["protobuf"], budget, 1)
        elif verb == "request":
            require("protobuf" in content["input"], "expected_protobuf")
            content["input"] = content["input"]["protobuf"]
        return p
    except (KeyError, TypeError, RecursionError, OverflowError):
        raise Invalid("invalid_protobuf") from None
