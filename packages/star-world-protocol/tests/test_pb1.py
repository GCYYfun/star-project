"""Negative wire tests deliberately construct values outside the application codec."""

from dataclasses import replace
from struct import pack

import pytest
from star_world_protocol import Invalid, Packet
from star_world_protocol.interaction.codec import SAFE, dumps
from star_world_protocol.quic import Encoding, messages, pb1
from star_world_protocol.quic.encoding import Binding
from star_world_protocol.quic.pb1.layouts import INTERACTION, OUTCOME
from star_world_protocol.quic.pb1.values import DATA, OBJECT, TEXT, VALUE
from star_world_protocol.quic.pb1.wire import Budget, read_int, varint


def parse(codec, raw):
    return codec.read(raw, Budget(), 0)


def validation_error(codec, data, code):
    with pytest.raises(Invalid, match=code):
        parse(codec, data)


def test_literal_octets_and_presence():
    assert varint(150) == bytes.fromhex("96 01")
    assert read_int(varint((1 << 64) - 1), 0) == ((1 << 64) - 1, 10)
    # Empty, null, false, integer 0 and present-but-empty bytes are distinct.
    for value, wire in [
        (None, "08 00"),
        (False, "10 00"),
        (0, "18 00"),
        (-1, "18 01"),
        ({}, "32 00"),
        ([], "3a 00"),
        ("", "2a 00"),
    ]:
        assert VALUE.pack(value) == bytes.fromhex(wire)
        decoded = parse(VALUE, bytes.fromhex(wire))
        assert decoded == value and type(decoded) is type(value)
    assert DATA.pack({"protobuf": b""}) == b"\x12\x00"
    validation_error(DATA, b"", "invalid_oneof")
    validation_error(DATA, b"\x12\x00\x0a\x02\x08\x00", "invalid_oneof")
    validation_error(VALUE, b"\x08\x01", "unknown_enum")
    validation_error(VALUE, b"\x10\x02", "invalid_boolean")
    validation_error(VALUE, b"\x2a\x01\xff", "invalid_utf8")
    validation_error(VALUE, b"\x2a\x02\x01", "truncated_field")
    validation_error(VALUE, b"\x08\x80", "truncated_varint")
    validation_error(VALUE, b"\x08" + b"\xff" * 10, "varint_overflow")
    validation_error(VALUE, b"\x13", "invalid_tag")
    validation_error(VALUE, b"\x08\x00\x48\x00", "unknown_field")
    validation_error(VALUE, b"\x0a\x00", "wrong_wire_type")


def test_values_are_not_lossy_or_mergeable():
    tree = {"a": [None, False, 0, 1.25, {"🌊": "岛"}], "b": SAFE, "c": -SAFE, "d": -0.0}
    decoded = parse(VALUE, VALUE.pack(tree))
    assert decoded == tree and type(decoded["d"]) is int
    assert dumps(tree, canonical=True) == dumps({**tree, "d": 0}, canonical=True)
    assert dumps({"z": 0}, canonical=True) != dumps({"z": False}, canonical=True)
    validation_error(VALUE, b"\x21" + pack("<d", float("nan")), "invalid_number")
    validation_error(VALUE, b"\x21" + pack("<d", float(1 << 53)), "invalid_integer")
    validation_error(VALUE, b"\x18" + varint(1 << 54), "invalid_integer")
    validation_error(OBJECT, OBJECT.pack({"same": 0}) * 2, "duplicate_key")
    validation_error(TEXT, TEXT.pack({"text": "abc"}) * 2, "duplicate_field")
    with pytest.raises(Invalid, match="field_limit"):
        VALUE.read(VALUE.pack(tree), Budget(fields=2), 0)
    with pytest.raises(Invalid, match="too_deep"):
        VALUE.read(VALUE.pack(tree), Budget(), 199)


def test_response_depends_on_original_request():
    ask = messages.query("a", "world", "system", "leave", {})
    answer = messages.answer(ask, output={})
    raw = pb1.encode(answer, request=ask)
    with pytest.raises(Invalid, match="response_mismatch"):
        pb1.decode(raw)
    with pytest.raises(Invalid, match="response_mismatch"):
        pb1.decode(raw, request=messages.query("a", "world", "system", "join", {}))
    assert pb1.decode(raw, request=ask) == answer
    validation_error(INTERACTION, raw + raw, "duplicate_field")
    # An ignorable envelope field and an unknown field inside a typed value differ.
    assert pb1.decode(raw + varint(100 << 3) + b"\x00", request=ask) == answer
    invalid = replace(answer, recipient="other")
    with pytest.raises(Invalid, match="response_mismatch"):
        pb1.encode(invalid, request=ask)


def test_business_representation_is_pinned_to_the_contract():
    content = {
        "outcome_id": "o",
        "refs": ["a"],
        "status": "completed",
        "sequence": 0,
        "data": {"text": "ok"},
    }
    result = Packet.create("world", "a", "message", "outcome", content)
    typed = {"output_schema": {"type": "object"}}
    default = pb1.decode(pb1.encode(result))
    explicit = pb1.decode(pb1.encode(result, spec=typed))
    assert default != explicit
    assert pb1.resolve(default, {}) == pb1.resolve(explicit, typed) == result
    with pytest.raises(Invalid, match="expected_protobuf"):
        pb1.resolve(explicit, {})
    with pytest.raises(Invalid, match="expected_value"):
        pb1.resolve(default, typed)
    with pytest.raises(Invalid, match="self_reference"):
        messages.delivery(replace(result, content={**content, "refs": ["o"]}))
    body = {**content, "data": {"protobuf": b""}}
    wire = OUTCOME.pack(body)
    assert b"\x20\x00" in wire
    validation_error(OUTCOME, wire.replace(b"\x20\x00", b""), "field_presence")
    validation_error(OUTCOME, wire.replace(b"\x18\x03", b"\x18\x07"), "unknown_enum")


def test_raw_params_cannot_be_treated_as_a_json_object():
    raw = INTERACTION.pack(
        {
            "id": "e",
            "sender": "a",
            "recipient": "b",
            "message": {
                "action": {
                    "name": "pay",
                    "action_id": "t",
                    "params": {"protobuf": b"{}"},
                    "intent": "",
                }
            },
        }
    )
    packet = pb1.decode(raw)
    messages.delivery(packet)
    with pytest.raises(Invalid, match="expected_value"):
        pb1.resolve(packet, {"input_schema": {"type": "object"}})


def test_protocol_and_encoding_have_no_autodetection():
    login = messages.query("a", "c", "observe", "authenticate", {"token": "abc"})
    obs = Binding(Encoding.PROTOBUF, observation=True)
    data = obs.encode(login)
    assert obs.decode(data) == login
    with pytest.raises(Invalid):
        Binding(Encoding.PROTOBUF).encode(login)
    with pytest.raises(Invalid):
        Binding(Encoding.PROTOBUF).decode(data)
    with pytest.raises(Invalid):
        obs.decode(data + b"\x20\x00")
    with pytest.raises(Invalid):
        Binding(Encoding.JSON, observation=True).decode(data)
    with pytest.raises(ValueError):
        Binding("auto")
