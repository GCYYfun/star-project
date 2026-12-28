"""Fixed, non-secret comparison frames for implementers of other language bindings."""

import json

from ..interaction.codec import Packet
from . import json1, pb1
from .framing import Kind, frame


def wire_examples() -> list[dict]:
    """Each frame starts at the TLV type. A stream preface occurs only once and is separate."""
    samples = []

    def add(packet: Packet, stream: Kind, *, request=None):
        observation = packet.family == "observe"
        raw = json1.encode(packet)
        binary = pb1.encode(packet, request=request, observation=observation)
        entry = {
            "stream": stream.name,
            "envelope": json.loads(raw),
            "json1_frame_hex": frame(raw).hex(),
            "pb1_frame_hex": frame(binary).hex(),
        }
        if request:
            entry["response_to"] = request.id
        if packet.family == "message":
            entry["websocket"] = packet.encode()
        samples.append(entry)
        return packet

    lookup = add(
        Packet(
            "e1",
            "sailor",
            "station",
            "capability",
            "request",
            {
                "request_id": "r1",
                "method": "list",
                "input": {},
            },
        ),
        Kind.EXCHANGE,
    )
    add(
        Packet(
            "e2",
            "station",
            "sailor",
            "capability",
            "response",
            {
                "request_id": "r1",
                "output": {
                    "tools": [
                        {
                            "name": "tide.read",
                            "revision": "1",
                            "description": "Read the local tide",
                            "input_schema": {"type": "object"},
                        }
                    ],
                    "events": [
                        {
                            "name": "tide.changed",
                            "revision": "1",
                            "description": "Tide update",
                            "direction": "emits",
                        }
                    ],
                },
            },
        ),
        Kind.EXCHANGE,
        request=lookup,
    )
    add(
        Packet(
            "e3",
            "sailor",
            "station",
            "message",
            "action",
            {
                "action_id": "a1",
                "name": "tide.read",
                "revision": "1",
                "intent": "检查潮位",
                "params": {"values": [None, False, 0, -4, 0.25, "", {}, []]},
            },
            1800000000000,
        ),
        Kind.DELIVERY,
    )
    for sequence, (status, text) in enumerate(
        [("accepted", "Reading"), ("completed", "High tide")]
    ):
        add(
            Packet(
                f"e{sequence + 4}",
                "station",
                "sailor",
                "message",
                "outcome",
                {
                    "outcome_id": f"o{sequence}",
                    "refs": ["a1"],
                    "sequence": sequence,
                    "status": status,
                    "data": {"text": text},
                },
            ),
            Kind.DELIVERY,
        )
    add(
        Packet(
            "e6",
            "station",
            "sailor",
            "message",
            "event",
            {
                "event_id": "n1",
                "name": "tide.changed",
                "revision": "1",
                "data": {"text": "High tide"},
                "refs": ["a1"],
            },
        ),
        Kind.DELIVERY,
    )
    add(
        Packet(
            "e7",
            "station",
            "collector",
            "observe",
            "notice",
            {
                "event": "records",
                "data": {
                    "source_instance": "station.1",
                    "records": [
                        {"time_unix_ms": 1800000000001, "kind": "log", "data": {"text": "sample"}}
                    ],
                },
            },
        ),
        Kind.DELIVERY,
    )
    close = add(
        Packet(
            "e8",
            "sailor",
            "station",
            "system",
            "request",
            {
                "request_id": "r2",
                "method": "leave",
                "input": {},
            },
        ),
        Kind.EXCHANGE,
    )
    add(
        Packet(
            "e9",
            "station",
            "sailor",
            "system",
            "response",
            {
                "request_id": "r2",
                "output": {},
            },
        ),
        Kind.EXCHANGE,
        request=close,
    )
    add(
        Packet(
            "e10",
            "station",
            "collector",
            "observe",
            "notice",
            {"event": "runtime.state", "data": {"source_instance": "station.1", "state": "ready"}},
        ),
        Kind.DELIVERY,
    )
    reverse = add(
        Packet(
            "e11",
            "collector",
            "station",
            "observe",
            "request",
            {
                "request_id": "r3",
                "method": "runtime.snapshot",
                "input": {"target_instance": "station.1"},
            },
        ),
        Kind.EXCHANGE,
    )
    add(
        Packet(
            "e12",
            "station",
            "collector",
            "observe",
            "response",
            {"request_id": "r3", "output": {"target_instance": "station.1", "state": "sampling"}},
        ),
        Kind.EXCHANGE,
        request=reverse,
    )
    return samples
