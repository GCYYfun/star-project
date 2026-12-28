"""Read the exported wire samples using only the standard Protobuf runtime.

Run with an optional second argument to compare a protoc-built descriptor set.
This program deliberately never imports a Star package.
"""

import argparse
import json
from pathlib import Path

from google.protobuf import descriptor_pb2, descriptor_pool, message_factory


def unframe(value: str) -> bytes:
    """Sample type is zero, followed by a minimally sized QUIC integer and the body."""
    raw = bytes.fromhex(value)
    if len(raw) < 3 or raw[0] != 0:
        raise ValueError("invalid frame")
    width = 1 << (raw[1] >> 6)
    length = int.from_bytes(raw[1 : 1 + width], "big") & ((1 << (8 * width - 2)) - 1)
    if width > 1 and length < 1 << (4 * width - 2):
        raise ValueError("overlong length")
    body = raw[width + 1 :]
    if not 0 < len(body) == length <= 1 << 20:
        raise ValueError("invalid payload length")
    return body


def verify(folder: Path, compiled: Path | None = None):
    blob = (folder / "swp.pb").read_bytes()
    if compiled and compiled.read_bytes() != blob:
        raise ValueError("descriptor sets differ")
    pool = descriptor_pool.DescriptorPool()
    for source in descriptor_pb2.FileDescriptorSet.FromString(blob).file:
        pool.Add(source)
    index = json.loads((folder / "pb1.bindings.json").read_text())
    frames = json.loads((folder / "frames.json").read_text())
    packets = {}
    for sample in frames:
        json1 = json.loads(unframe(sample["json1_frame_hex"]))
        if json1 != sample["envelope"]:
            raise ValueError("JSON frame does not match the example")
        family = json1["type"]
        root = index["observation" if family == "observe" else "interaction"]
        cls = message_factory.GetMessageClass(pool.FindMessageTypeByName(root))
        raw = unframe(sample["pb1_frame_hex"])
        packet = cls.FromString(raw)
        if (
            packet.id != json1["id"]
            or packet.sender != json1["sender"]
            or packet.recipient != json1["recipient"]
            or packet.WhichOneof("body") != family
            or getattr(packet, family).WhichOneof("body") != json1["payload"]["type"]
            or packet.SerializeToString(deterministic=True) != raw
        ):
            raise ValueError(f"mismatch for {json1['id']}")
        packets[packet.id] = packet
    return packets


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("compiled", type=Path, nargs="?")
    args = parser.parse_args()
    result = verify(args.folder, args.compiled)
    print(f"{len(result)} matching envelope pairs")
