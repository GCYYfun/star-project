"""Descriptor-driven checks which must precede a merging Protobuf parser."""

import math
import struct

from google.protobuf.descriptor import Descriptor
from google.protobuf.descriptor import FieldDescriptor as Field

from ...interaction.codec import require
from .wire import Budget, read_int, scan

_FIXED64 = {Field.TYPE_DOUBLE, Field.TYPE_FIXED64, Field.TYPE_SFIXED64}
_FIXED32 = {Field.TYPE_FLOAT, Field.TYPE_FIXED32, Field.TYPE_SFIXED32}
_LENGTH = {Field.TYPE_MESSAGE, Field.TYPE_BYTES, Field.TYPE_STRING}


def _kind(field: Field) -> int:
    if field.type in _FIXED64:
        return 1
    if field.type in _FIXED32:
        return 5
    if field.type in _LENGTH:
        return 2
    require(field.type != Field.TYPE_GROUP, "unsupported_group")
    return 0


def _scalar(field: Field, value: int | bytes):
    t = field.type
    if t == Field.TYPE_BOOL:
        require(value in (0, 1), "invalid_boolean")
    elif t in (Field.TYPE_ENUM, Field.TYPE_INT32):
        require(value < 2**31 or value >= 2**64 - 2**31, "invalid_int32")
        number = value if value < 2**31 else value - 2**64
        if t == Field.TYPE_ENUM:
            require(number in field.enum_type.values_by_number, "unknown_enum")
    elif t in (Field.TYPE_UINT32, Field.TYPE_SINT32):
        require(value < 2**32, "invalid_uint32")
    elif t in (Field.TYPE_FLOAT, Field.TYPE_DOUBLE):
        fmt = "<f" if t == Field.TYPE_FLOAT else "<d"
        require(math.isfinite(struct.unpack(fmt, value)[0]), "nonfinite_float")
    elif t == Field.TYPE_STRING:
        value.decode("utf-8", errors="strict")


def _packed(raw: bytes, field: Field, kind: int, budget: Budget):
    offset = 0
    while offset < len(raw):
        budget.fields -= 1
        require(budget.fields >= 0, "field_limit")
        if kind == 0:
            value, offset = read_int(raw, offset)
        else:
            size = 4 if kind == 5 else 8
            require(offset + size <= len(raw), "truncated_packed")
            value = raw[offset : offset + size]
            offset += size
        _scalar(field, value)


def validate(raw: bytes, message: Descriptor, budget: Budget, depth: int = 0):
    """Return the encoded map key when validating an implicit map entry."""
    require(depth < 64, "too_deep")
    seen = set()
    selected = set()
    maps: dict[int, set] = {}
    is_entry = message.GetOptions().map_entry
    if is_entry:
        kind = _kind(message.fields_by_number[1])
        key = {0: 0, 1: bytes(8), 2: b"", 5: bytes(4)}[kind]
    else:
        key = None
    for number, kind, value in scan(raw, budget):
        field = message.fields_by_number.get(number)
        require(field is not None, "unknown_field")
        if not field.is_repeated:
            require(number not in seen, "duplicate_field")
            seen.add(number)
        if group := field.containing_oneof:
            require(group.index not in selected, "invalid_oneof")
            selected.add(group.index)
        expected = _kind(field)
        if field.is_repeated and kind == 2 and expected != 2:
            _packed(value, field, expected, budget)
            continue
        require(expected == kind, "wrong_wire_type")
        if field.type == Field.TYPE_MESSAGE:
            child = field.message_type
            entry = validate(value, child, budget, depth + 1)
            if child.GetOptions().map_entry:
                keys = maps.setdefault(number, set())
                require(entry not in keys, "duplicate_map_key")
                keys.add(entry)
        else:
            _scalar(field, value)
            if is_entry and number == 1:
                key = value
    return key
