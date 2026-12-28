"""Compare portable contracts with real traffic and independent negative vectors."""

import asyncio
import json

import pytest
from jsonschema import Draft202012Validator
from star_world_protocol import SUBPROTOCOL, Packet, catalog_schema, quic, wire_schema
from star_world_protocol.quic import json1

from examples.export_contracts import export
from examples.station import run
from tests.ac_session import APPS


def test_export_has_only_public_contracts(tmp_path):
    export(tmp_path)
    catalog = json.loads((tmp_path / "catalog.schema.json").read_text())
    assert catalog == catalog_schema()
    Draft202012Validator.check_schema(catalog)
    validator = Draft202012Validator(catalog)
    expected = {
        "world": {
            "world.look",
            "world.sense",
            "world.use",
            "world.walk",
            "world.approach",
            "world.observe",
            "world.join",
        },
        "inbox": {
            "link.history",
            "link.profile",
            "link.overview",
            "link.journey",
            "link.notes",
            "link.proposals",
        },
        "keeper": {
            "link.meet",
            "link.say",
            "resident.help",
            "resident.explore",
            "resident.withdraw",
            "resident.suggestions",
            "resident.review",
        },
        "ferryman": {"link.meet", "link.contact"},
        "assistant": {"link.say"},
    }
    for actor, required in expected.items():
        saved = json.loads((tmp_path / f"{actor}.json").read_text())
        validator.validate(saved)
        tools = {tool["name"] for tool in saved["tools"]}
        assert tools >= required
        assert (
            not {
                "harbor.light-lamp",
                "harbor.arrival",
                "resident.coordinate",
                "resident.duties",
                "resident.survey",
                "resident.visitor",
                "outing.choose",
                "outing.arrive",
                "project.suggest",
                "project.open",
            }
            & tools
        )
        for entry in saved["tools"]:
            Draft202012Validator.check_schema(entry["input_schema"])
            Draft202012Validator.check_schema(entry["output_schema"])
    for service in ("directory", "world"):
        saved = json.loads((tmp_path / f"ac/1/{service}.json").read_text())
        validator.validate(saved)
        names = {tool["name"] for tool in saved["tools"]}
        if service == "directory":
            assert names == {"ac.attach", "ac.renew", "ac.detach"}
        else:
            assert names == {"world.join", "world.sense", "world.walk", "world.use"}
    for name, package in (("inbox", "star-link"), ("harbor", "star-game")):
        path = f"ac/1/{name}.json"
        public = (APPS / package / "contracts" / path).read_bytes()
        assert (tmp_path / path).read_bytes() == public
        validator.validate(json.loads(public))
    assert not list(tmp_path.glob("*.sqlite"))


@pytest.mark.parametrize(("binding", "protocol"), [("ws", SUBPROTOCOL), ("quic", quic.INTERACTION)])
async def test_wire_document_recognizes_the_network_example(binding, protocol, monkeypatch):
    captured = []
    if binding == "ws":
        encode = Packet.encode

        def encode_ws(self):
            raw = encode(self)
            captured.append(json.loads(raw))
            return raw

        monkeypatch.setattr(Packet, "encode", encode_ws)
    else:
        encode = json1.encode

        def encode_quic(packet):
            raw = encode(packet)
            captured.append(json.loads(raw))
            return raw

        monkeypatch.setattr(json1, "encode", encode_quic)
    await run(binding)
    doc = wire_schema(protocol)
    Draft202012Validator.check_schema(doc)
    validator = Draft202012Validator(doc)
    assert {"action", "outcome", "event", "response", "request"} <= {
        p["payload"]["type"] for p in captured
    }
    for packet in captured:
        validator.validate(packet)


async def test_observation_is_distinct_from_interaction(tmp_path, monkeypatch):
    seen = []
    encode = json1.encode

    def capture(packet):
        raw = encode(packet)
        seen.append(json.loads(raw))
        return raw

    monkeypatch.setattr(json1, "encode", capture)
    collector = quic.Collector(
        [quic.ObservationGrant("agent", "key", frozenset({"demo"}), frozenset({"demo"}))]
    )
    cert, key = quic.local_certificate(tmp_path)
    async with (
        asyncio.timeout(8),
        collector.listen("127.0.0.1", 0, quic.ServerTLS(cert, key)) as port,
        quic.Observer(
            quic.Target("127.0.0.1", port, cert), identity="agent", token="key"
        ) as observer,
    ):
        records = [{"kind": "log", "time_unix_ms": 1670000000000, "data": {"text": "ready"}}]
        async with await observer.subscribe("demo") as stream:
            await observer.upload_confirmed("demo", records)
            assert await anext(stream) == records
        assert await observer.query("demo") == records
    assert seen
    doc = wire_schema(quic.OBSERVABILITY)
    Draft202012Validator.check_schema(doc)
    allowed, denied = Draft202012Validator(doc), Draft202012Validator(wire_schema(quic.INTERACTION))
    for packet in seen:
        allowed.validate(packet)
        assert not denied.is_valid(packet)


def test_explicit_version_is_a_binding_rule():
    ws = Draft202012Validator(wire_schema())
    fast = Draft202012Validator(wire_schema(quic.INTERACTION))
    data = {"name": "count", "intent": "add", "action_id": "x", "params": {}, "revision": "3"}
    packet = Packet.create("a", "b", "message", "action", data).fields()
    assert ws.is_valid(packet) and not fast.is_valid(packet)
    del data["revision"]
    assert fast.is_valid(packet) and not ws.is_valid(packet)
    data["undeclared"] = True
    assert not fast.is_valid(packet)
    with pytest.raises(ValueError):
        wire_schema("unknown")


def test_exported_frames_preserve_presence_and_agree_on_both_encodings(tmp_path):
    from google.protobuf import descriptor_pb2, descriptor_pool, message_factory
    from star_world_protocol.quic import pb1

    from examples.check_contracts import unframe, verify

    export(tmp_path)
    ordinary = verify(tmp_path)
    assert len(ordinary) == 12
    assert ordinary["e10"].observe.notice.event == "runtime.state"
    assert ordinary["e11"].observe.request.method == "runtime.snapshot"
    assert ordinary["e12"].observe.response.request_id == "r3"
    assert ordinary["e4"].message.outcome.HasField("sequence")
    assert ordinary["e4"].message.outcome.sequence == 0
    assert ordinary["e9"].system.response.output.WhichOneof("body") == "protobuf"
    assert ordinary["e9"].system.response.output.protobuf == b""
    values = ordinary["e3"].message.action.params.value.object.entries[0].value.array.items
    assert [v.WhichOneof("body") for v in values] == [
        "null",
        "flag",
        "integer",
        "integer",
        "real",
        "text",
        "object",
        "array",
    ]
    assert not values[1].flag and values[3].integer == -4
    assert not values[-2].object.entries and not values[-1].array.items
    descriptor = descriptor_pb2.FileDescriptorSet.FromString((tmp_path / "swp.pb").read_bytes())
    pool = descriptor_pool.DescriptorPool()
    pool.Add(descriptor.file[0])
    index = json.loads((tmp_path / "pb1.bindings.json").read_text())
    body_type = index["methods"]["capability.list"]["output"]
    catalog = message_factory.GetMessageClass(pool.FindMessageTypeByName(body_type))
    assert (
        catalog.FromString(ordinary["e2"].capability.response.output.protobuf).tools[0].name
        == "tide.read"
    )

    packets = {}
    for sample in json.loads((tmp_path / "frames.json").read_text()):
        doc = sample["envelope"]
        observe = doc["type"] == "observe"
        protocol = quic.OBSERVABILITY if observe else quic.INTERACTION
        Draft202012Validator(wire_schema(protocol)).validate(doc)
        if "websocket" in sample:
            packet = Packet.decode(sample["websocket"])
            assert json.loads(json1.encode(packet)) == doc
        read = pb1.decode(
            unframe(sample["pb1_frame_hex"]),
            request=packets.get(sample.get("response_to")),
            observation=observe,
        )
        if read.family == "message":
            read = pb1.resolve(read, {})
        assert read.fields() == doc
        packets[read.id] = read


def test_archive_is_reproducible_and_excludes_local_files(tmp_path):
    from hashlib import sha256
    from zipfile import ZipFile

    folder = tmp_path / "public"
    folder.mkdir()
    (folder / "private.txt").write_text("unrelated file")
    a, b = tmp_path / "a.zip", tmp_path / "b.zip"
    export(folder, archive=a)
    export(folder, archive=b)
    assert a.read_bytes() == b.read_bytes()
    with ZipFile(a) as release:
        assert "private.txt" not in release.namelist()
        assert "check_contracts.py" in release.namelist()
        entries = [line.split("  ") for line in release.read("SHA256SUMS").decode().splitlines()]
        assert {name for _, name in entries} == set(release.namelist()) - {"SHA256SUMS"}
        for digest, name in entries:
            assert sha256(release.read(name)).hexdigest() == digest


def test_generated_message_can_initiate_an_action(tmp_path):
    from google.protobuf import descriptor_pb2, descriptor_pool, message_factory
    from star_world_protocol.quic import pb1

    export(tmp_path)
    descriptor = descriptor_pb2.FileDescriptorSet.FromString((tmp_path / "swp.pb").read_bytes())
    pool = descriptor_pool.DescriptorPool()
    pool.Add(descriptor.file[0])
    name = json.loads((tmp_path / "pb1.bindings.json").read_text())["interaction"]
    envelope = message_factory.GetMessageClass(pool.FindMessageTypeByName(name))
    packet = envelope(id="compiled", sender="guest", recipient="station")
    action = packet.message.action
    action.action_id = "c1"
    action.name = "tide.read"
    action.params.value.object.entries.add(key="level").value.integer = -13
    action.params.value.object.entries.add(key="forecast").value.flag = False
    raw = packet.SerializeToString()
    result = pb1.resolve(pb1.decode(raw), {})
    assert result.content["params"] == {"level": -13, "forecast": False}
    assert pb1.encode(result) == raw
