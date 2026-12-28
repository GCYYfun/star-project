"""SWP 0.4 binding, with a single active revision per business name/direction."""

from dataclasses import replace

from ..interaction.codec import Packet, dumps, loads, require


def encode(packet: Packet) -> bytes:
    # The 0.4 wire resolves a revision through the endpoint's active contract.
    if packet.family == "message" and packet.verb in ("action", "event"):
        content = packet.content.copy()
        content.pop("revision", None)
        packet = replace(packet, content=content)
    return dumps(packet.fields()).encode()


def decode(raw: bytes) -> Packet:
    packet = Packet.read(loads(raw), check=False)
    if packet.family in ("observe", "debug"):
        require(packet.timestamp is None, "unexpected_timestamp")
    return packet
