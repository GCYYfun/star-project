"""SWP Data.value has JSON semantics but a native, integer-preserving wire tree."""

import math

from ...interaction.codec import SAFE, Invalid, require
from .wire import BOOLEAN, DOUBLE, RAW, SINT, STRING, UINT, Codec, record


def _write(value):
    if value is None:
        return {"null": 0}
    if isinstance(value, bool):
        return {"flag": value}
    if type(value) in (float, int):
        if isinstance(value, float):
            require(math.isfinite(value), "invalid_number")
            if not value.is_integer():
                return {"real": value}
        require(abs(value) <= SAFE, "invalid_integer")
        return {"integer": int(value)}
    if isinstance(value, str):
        return {"text": value}
    if isinstance(value, dict):
        return {"object": value}
    if isinstance(value, list):
        return {"array": {"items": value}}
    raise Invalid("invalid_value")


def _read(fields):
    key, value = next(iter(fields.items()))
    if key == "null":
        require(value == 0, "unknown_enum")
        return None
    if key == "real" and value.is_integer():
        require(abs(value) <= SAFE, "invalid_integer")
        return int(value)
    if key == "array":
        return value["items"]
    return value


def _pairs(values):
    result = {}
    for pair in values["entries"]:
        key = pair["key"]
        require(key not in result, "duplicate_key")
        result[key] = pair["value"]
    return result


def _entries(item):
    require(isinstance(item, dict), "expected_object")
    return {"entries": [{"key": key, "value": value} for key, value in item.items()]}


# The lazy edge is needed only at children of an object or list.
_CHILD = Codec(2, lambda v: VALUE.pack(v), lambda value, b, d: VALUE.read(value, b, d), "Value")
PAIR = record({1: ("key", STRING), 2: ("value", _CHILD)})
OBJECT = record({1: ("entries", PAIR)}, repeated=("entries",)).mapped(_entries, _pairs)
ARRAY = record({1: ("items", _CHILD)}, repeated=("items",))
VALUE = record(
    {
        1: ("null", UINT),
        2: ("flag", BOOLEAN),
        3: ("integer", SINT),
        4: ("real", DOUBLE),
        5: ("text", STRING),
        6: ("object", OBJECT),
        7: ("array", ARRAY),
    },
    oneof=("null", "flag", "integer", "real", "text", "object", "array"),
).mapped(_write, _read)

DATA = record({1: ("value", VALUE), 2: ("protobuf", RAW)}, oneof=("value", "protobuf"))
TEXT = record({1: ("text", STRING)})
EMPTY = record({})


def native(codec: Codec) -> Codec:
    """Encode a fixed payload in Data.protobuf. b'' still has explicit presence."""

    def decode(raw, budget, depth):
        data = DATA.read(raw, budget, depth)
        require("protobuf" in data, "expected_protobuf")
        return codec.read(data["protobuf"], budget, depth + 1)

    return Codec(2, lambda v: DATA.pack({"protobuf": codec.pack(v)}), decode, DATA.shape)
