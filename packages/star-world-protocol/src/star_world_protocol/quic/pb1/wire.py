"""Bounded, presence-preserving Protobuf wire reader for SWP's fixed message layouts.

The supported core uses varints, double and delimited fields. We scan tags before
building a mapping so a duplicate can never be hidden by protobuf merge semantics.
"""

import math
import struct
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from ...interaction.codec import MAX_BYTES, SAFE, Invalid, require


def varint(value: int) -> bytes:
    require(type(value) is int and 0 <= value < 1 << 64, "invalid_varint")
    result = bytearray()
    while value >= 128:
        result.append((value & 127) | 128)
        value >>= 7
    result.append(value)
    return bytes(result)


def read_int(raw: bytes, at: int) -> tuple[int, int]:
    n = 0
    for shift in range(0, 64, 7):
        require(at < len(raw), "truncated_varint")
        part = raw[at]
        at += 1
        n |= (part & 127) << shift
        if part < 128:
            require(n < 1 << 64, "varint_overflow")
            return n, at
    raise Invalid("varint_overflow")


@dataclass(slots=True)
class Budget:
    fields: int = 100_000


def scan(raw: bytes, budget: Budget):
    require(len(raw) <= MAX_BYTES, "message_too_large")
    at = 0
    while at < len(raw):
        budget.fields -= 1
        require(budget.fields >= 0, "field_limit")
        tag, at = read_int(raw, at)
        number, kind = tag >> 3, tag & 7
        require(0 < number < 1 << 29 and kind in (0, 1, 2, 5), "invalid_tag")
        if kind == 0:
            value, at = read_int(raw, at)
        else:
            if kind == 2:
                size, at = read_int(raw, at)
            else:
                size = 8 if kind == 1 else 4
            end = at + size
            require(end <= len(raw), "truncated_field")
            value = raw[at:end]
            at = end
        yield number, kind, value


@dataclass(frozen=True, slots=True, eq=False)
class Layout:
    """The same tags used by the bounded reader are published to SDK authors."""

    fields: tuple[tuple[int, str, "Codec"], ...]
    repeated: frozenset[str]
    oneof: frozenset[str]
    reserved: tuple[int, ...]


type Shape = str | tuple[str, ...] | Layout


@dataclass(frozen=True, slots=True)
class Codec:
    kind: int
    pack: Callable[[Any], bytes]
    read: Callable[[Any, Budget, int], Any]

    shape: Shape

    def mapped(self, encode, decode, *, shape: Shape | None = None):
        return Codec(
            self.kind,
            lambda value: self.pack(encode(value)),
            lambda value, budget, depth: decode(self.read(value, budget, depth)),
            self.shape if shape is None else shape,
        )


def _bytes(value):
    require(isinstance(value, bytes), "expected_bytes")
    return value


def _unsigned(n):
    require(type(n) is int and 0 <= n <= SAFE, "invalid_integer")
    return n


def _signed(n):
    require(type(n) is int and abs(n) <= SAFE, "invalid_integer")
    return n


def _float(n):
    require(type(n) is float and math.isfinite(n), "invalid_number")
    return n


def _bool(n):
    require(n in (0, 1), "invalid_boolean")
    return bool(n)


def _string(value):
    require(isinstance(value, str), "invalid_string")
    try:
        return value.encode()
    except UnicodeError:
        raise Invalid("invalid_utf8") from None


def _decode(raw):
    try:
        return raw.decode()
    except UnicodeError:
        raise Invalid("invalid_utf8") from None


def _encode_bool(value):
    require(type(value) is bool, "invalid_boolean")
    return int(value)


RAW = Codec(2, _bytes, lambda blob, _, __: blob, "bytes")
STRING = RAW.mapped(_string, _decode, shape="string")
VARINT = Codec(0, varint, lambda value, _, __: value, "uint64")
UINT = VARINT.mapped(_unsigned, _unsigned)
SINT = VARINT.mapped(
    lambda n: (_signed(n) << 1) ^ (n >> 63), lambda n: _signed((n >> 1) ^ -(n & 1)), shape="sint64"
)
BOOLEAN = VARINT.mapped(_encode_bool, _bool, shape="bool")
DOUBLE = Codec(
    1,
    lambda n: struct.pack("<d", _float(n)),
    lambda v, _, __: _float(struct.unpack("<d", v)[0]),
    "double",
)


def enum(*names: str):
    """pb1 enum 0 denotes unspecified, and may not be selected."""

    def index(name):
        require(name in names, "unknown_enum")
        return names.index(name) + 1

    def lookup(n):
        require(0 < n <= len(names), "unknown_enum")
        return names[n - 1]

    return UINT.mapped(index, lookup, shape=names)


def record(
    fields: dict[int, tuple[str, Codec]],
    *,
    optional=(),
    repeated=(),
    oneof=(),
    extensible=False,
    reserved=(),
) -> Codec:
    """Fields are required unless explicitly optional, repeated or a oneof alternative."""
    keys = {key for key, _ in fields.values()}
    single_choice = frozenset(oneof)
    multi = frozenset(repeated)
    required = keys - multi - single_choice - set(optional)
    require(
        len(keys) == len(fields) and keys >= multi | single_choice | set(optional), "invalid_layout"
    )

    def check(body):
        require(isinstance(body, dict) and required <= body.keys() <= keys, "field_presence")
        if single_choice:
            require(len(single_choice.intersection(body)) == 1, "invalid_oneof")

    def encode(body):
        check(body)
        raw = bytearray()
        for number, (key, codec) in fields.items():
            if key not in body:
                continue
            values = body[key] if key in multi else (body[key],)
            require(isinstance(values, (list, tuple)), "expected_array")
            for item in values:
                block = codec.pack(item)
                raw += varint(number << 3 | codec.kind)
                if codec.kind == 2:
                    raw += varint(len(block))
                raw += block
                require(len(raw) <= MAX_BYTES, "message_too_large")
        return bytes(raw)

    def decode(raw, budget, depth):
        require(depth < 200, "too_deep")
        result = {key: [] for key in multi}
        for number, kind, value in scan(raw, budget):
            if number not in fields:
                require(extensible and number not in reserved, "unknown_field")
                continue
            key, codec = fields[number]
            require(kind == codec.kind, "wrong_wire_type")
            require(key in multi or key not in result, "duplicate_field")
            parsed = codec.read(value, budget, depth + 1)
            if key in multi:
                result[key].append(parsed)
            else:
                result[key] = parsed
        check(result)
        return result

    layout = Layout(
        tuple((number, name, codec) for number, (name, codec) in fields.items()),
        multi,
        single_choice,
        tuple(reserved),
    )
    return Codec(2, encode, decode, layout)
