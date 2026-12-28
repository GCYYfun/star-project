"""Shared SWP 0.4 semantics, independent of the selected wire encoding."""

from ..interaction.codec import (
    Packet,
    capability,
    check_reply,
    error_info,
    message,
    require,
    response,
    shape,
    strings,
    uid,
)
from .framing import Kind


def client_info(info):
    shape(info, "type", "name description")
    strings(info, "type")
    for key in ("name", "description"):
        require(isinstance(info.get(key, ""), str))


def request(p: Packet, kind: Kind, *, observation=False):
    c = p.content
    require(p.verb == "request", "expected_request")
    shape(c, "request_id method input")
    strings(c, "request_id method")
    args = c["input"]
    # Unknown pb1 methods carry opaque bytes, never decoded as a known input.
    require(isinstance(args, (dict, bytes)))
    method = c["method"]
    if observation:
        require(p.family in ("observe", "debug"))
        if kind == Kind.CONTROL:
            require(p.family == "observe")
            require(method == "authenticate")
            shape(args, "token")
            strings(args, "token")
        else:
            require(kind == Kind.EXCHANGE and method != "authenticate")
    elif kind == Kind.CONTROL:
        require(p.family == "system")
        if method == "connect":
            shape(args, "versions client token")
            strings(args, "token")
            versions = args["versions"]
            require(
                isinstance(versions, list)
                and versions
                and all(isinstance(v, str) and v for v in versions)
            )
            require(len(versions) == len(set(versions)))
            client_info(args["client"])
        else:
            require(method == "close")
            shape(args)
    elif kind == Kind.EXCHANGE:
        if p.family == "capability":
            if method in ("list", "get", "watch", "unwatch"):
                capability(p.verb, c)
        else:
            require(p.family == "system")
            if method == "join":
                shape(args, "client")
                client_info(args["client"])
            elif method == "leave":
                shape(args)
            else:
                require(method not in ("connect", "close"), "unexpected_request")
    else:
        require(False, "unexpected_request")
    return method, args


def delivery(p, *, native=False):
    if p.family == "capability" and p.verb == "changed":
        capability("changed", p.content, native=native)
        return
    # pb1 business bytes remain opaque until a recipient resolves its pinned contract.
    require(p.family == "message")
    c = p.content
    if p.verb == "outcome":
        message("outcome", c, data_types=(dict, bytes))
        return
    require("revision" not in c)
    if p.verb == "action":
        shape(c, "action_id name params", "intent")
        strings(c, "action_id name")
        require(isinstance(c["params"], (dict, bytes)))
        if "intent" in c:
            require(isinstance(c["intent"], str))
    elif p.verb == "event":
        message("event", c, explicit_revision=False, data_types=(dict, bytes))
    else:
        require(False, "unexpected_delivery")


def pair(p: Packet, reply: Packet, *, native=False):
    require(
        (reply.sender, reply.recipient, reply.family, reply.verb)
        == (p.recipient, p.sender, p.family, "response"),
        "response_mismatch",
    )
    response(reply.content)
    require(p.content["request_id"] == reply.content["request_id"], "request_id_mismatch")
    if reply.family == "capability":
        capability("response", reply.content, native=native)
        if "output" in reply.content:
            check_reply(p.content["method"], p.content["input"], reply.content["output"])


def answer(p: Packet, *, output=None, error=None):
    result = {"error": error} if error is not None else {"output": output}
    return Packet.create(
        p.recipient,
        p.sender,
        p.family,
        "response",
        {"request_id": p.content["request_id"], **result},
    )


def problem(code: str):
    return {"code": code, "message": "The request could not be fulfilled."}


def diagnostic(p: Packet):
    require(p.family == "system" and p.verb == "route_error")
    c = p.content
    shape(c, "related_envelope_id delivery error")
    strings(c, "related_envelope_id")
    require(c["delivery"] in ("unknown", "not_forwarded"))
    error_info(c["error"])


def query(sender, recipient, family, method, args, request_id=None):
    return Packet.create(
        sender,
        recipient,
        family,
        "request",
        {"request_id": request_id or uid(), "method": method, "input": args},
    )
