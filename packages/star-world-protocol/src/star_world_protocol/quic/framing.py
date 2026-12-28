"""SWP 0.4. Preface on the initiating direction only, minimal QUIC varints."""

import asyncio
from enum import IntEnum

from ..interaction.codec import MAX_BYTES, Invalid, require

INTERACTION = "swp-interaction/0.4-json1"
OBSERVABILITY = "swp-observability/0.4-json1"
INTERACTION_PB1 = "swp-interaction/0.4-pb1"
OBSERVABILITY_PB1 = "swp-observability/0.4-pb1"


class Kind(IntEnum):
    CONTROL = 0
    EXCHANGE = 1
    DELIVERY = 2


def varint(value: int) -> bytes:
    require(0 <= value < 1 << 62, "invalid_varint")
    for prefix, width in enumerate((1, 2, 4, 8)):
        bits = width * 8 - 2
        if value < 1 << bits:
            return (value | (prefix << bits)).to_bytes(width)
    raise Invalid("invalid_varint")


async def read_varint(reader: asyncio.StreamReader) -> int:
    first = (await reader.readexactly(1))[0]
    width = 1 << (first >> 6)
    rest = await reader.readexactly(width - 1)
    value = int.from_bytes(bytes([first & 63]) + rest)
    require(width == len(varint(value)), "non_minimal_varint")
    return value


def frame(data: bytes) -> bytes:
    require(0 < len(data) <= MAX_BYTES, "invalid_size")
    return bytes([0]) + varint(len(data)) + data


async def read_frame(reader: asyncio.StreamReader) -> bytes:
    require(await read_varint(reader) == 0, "invalid_frame")
    length = await read_varint(reader)
    require(0 < length <= MAX_BYTES, "invalid_size")
    return await reader.readexactly(length)


async def preface(reader: asyncio.StreamReader, stream: int) -> Kind:
    value = await read_varint(reader)
    require(value in Kind, "unknown_stream_type")
    kind = Kind(value)
    require(bool(stream & 2) == (kind == Kind.DELIVERY), "invalid_direction")
    return kind
