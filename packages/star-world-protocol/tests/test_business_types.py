"""Provisioning, independent standard encoders, malformed wire and actual QUIC exchanges."""

import asyncio
import base64
import sqlite3
from contextlib import closing
from hashlib import sha256

import pytest
from google.protobuf import descriptor_pb2 as pb
from google.protobuf import descriptor_pool, message_factory
from star_world_protocol import Credential, Event, Invalid, Packet, Router, SWPClient, Tool, quic

F = pb.FieldDescriptorProto
FULL_NAME = "island.Waypoint"


def artifact():
    files = pb.FileDescriptorSet()
    api = files.file.add(name="island.proto", syntax="proto3", package="island")
    api.dependency.append("direction.proto")
    shape = api.message_type.add(name="Waypoint")
    shape.oneof_decl.add(name="locator")
    fields = [
        ("name", F.TYPE_STRING),
        ("offset", F.TYPE_SINT32),
        ("steps", F.TYPE_INT32),
        ("port", F.TYPE_INT32),
        ("reef", F.TYPE_BOOL),
        ("token", F.TYPE_BYTES),
        ("day", F.TYPE_INT64),
        ("direction", F.TYPE_ENUM),
        ("tags", F.TYPE_MESSAGE),
        ("depth", F.TYPE_DOUBLE),
    ]
    for number, (name, kind) in enumerate(fields, 1):
        field = shape.field.add(number=number, name=name, type=kind, label=F.LABEL_OPTIONAL)
        if number in (3, 9):
            field.label = F.LABEL_REPEATED
        if number in (4, 5):
            field.oneof_index = 0
        if number == 8:
            field.type_name = ".island.Direction"
        if number == 9:
            field.type_name = ".island.Waypoint.TagsEntry"
    pair = shape.nested_type.add(name="TagsEntry")
    pair.options.map_entry = True
    for i, name in enumerate(("key", "value"), 1):
        pair.field.add(name=name, number=i, type=F.TYPE_STRING, label=F.LABEL_OPTIONAL)
    dep = files.file.add(name="direction.proto", syntax="proto3", package="island")
    enum = dep.enum_type.add(name="Direction")
    enum.value.add(name="NONE", number=0)
    enum.value.add(name="NORTH", number=1)
    return files


def standard(files):
    pool = descriptor_pool.DescriptorPool()
    for f in reversed(files.file):
        pool.Add(f)
    return message_factory.GetMessageClass(pool.FindMessageTypeByName(FULL_NAME))


@pytest.fixture
def definitions():
    types = quic.ProtobufTypes(publish=True)
    raw = artifact().SerializeToString()
    key = types.register(raw)
    schema = types.reference(FULL_NAME, key)
    return types, schema, key


def test_independent_standard_message_and_sdk_encode_the_same_payload(definitions):
    types, schema, key = definitions
    message = standard(artifact())
    item = message(
        name="灯塔",
        offset=-7,
        steps=[0, 9, 4],
        reef=False,
        day=2**60,
        token=b"\xff\x00",
        direction=1,
        tags={"port": "home"},
        depth=4.25,
    )
    raw = item.SerializeToString(deterministic=True)
    data = {
        "name": "灯塔",
        "offset": -7,
        "steps": [0, 9, 4],
        "reef": False,
        "day": str(2**60),
        "token": "/wA=",
        "direction": "NORTH",
        "tags": {"port": "home"},
        "depth": 4.25,
    }
    ref = schema["protobuf"]
    assert types.unpack(ref, raw) == data
    assert types.pack(ref, data) == raw
    assert types.unpack(ref, b"") == {}
    assert types.unpack(ref, b"\x18\x01\x1a\x02\x02\x03") == {"steps": [1, 2, 3]}
    with pytest.raises(Invalid, match="unknown_type"):
        types.reference("island.Place", key)


@pytest.mark.parametrize(
    ("raw", "error"),
    [
        (b"\x0a\x01A\x0a\x01B", "duplicate_field"),
        (b"\x20\x01\x28\x00", "invalid_oneof"),
        (b"\x28\x02", "invalid_boolean"),
        (b"\x40\x03", "unknown_enum"),
        (b"\x78\x00", "unknown_field"),
        (b"\x08\x01", "wrong_wire_type"),
        (b"\x1a\x01\x80", "truncated_varint"),
        (b"\x4a\x03\x0a\x01x" * 2, "duplicate_map_key"),
        (b"\x4a\x00\x4a\x02\x0a\x00", "duplicate_map_key"),
        (b"\x51" + bytes.fromhex("000000000000f87f"), "nonfinite_float"),
    ],
)
def test_mergeable_or_unknown_wire_is_rejected_before_standard_parsing(definitions, raw, error):
    types, schema, _ = definitions
    with pytest.raises(Invalid, match=error):
        types.unpack(schema["protobuf"], raw)


@pytest.mark.parametrize(
    "value",
    [
        {"name": None},
        {"day": 32},
        {"name": 0},
        {"foo": False},
        {"direction": "EAST"},
        {"token": "**"},
        {"reef": 0},
        {"steps": ["q"]},
        {"port": 3, "reef": True},
    ],
)
def test_wire_cannot_silently_coerce_an_invalid_object(definitions, value):
    types, schema, _ = definitions
    with pytest.raises(Invalid):
        types.pack(schema["protobuf"], value)


def test_import_boundaries_and_registration_are_explicit(definitions):
    types, schema, key = definitions
    tool = Tool(
        {"name": "where", "revision": "1", "description": "read", "input_schema": schema},
        lambda *_: {},
    )
    for build in (
        lambda: SWPClient("ws://localhost", identity="w", token="t", tools=[tool]),
        lambda: quic.Client(quic.Target("localhost", 1), identity="w", token="t", types=types),
        lambda: quic.Client(
            quic.Target("localhost", 1), identity="w", token="t", encoding="pb1", tools=[tool]
        ),
    ):
        with pytest.raises(Invalid):
            build()
    files = artifact()
    files.file.pop()
    with pytest.raises(Invalid, match="missing_dependency"):
        types.register(files.SerializeToString())
    files = artifact()
    files.file.add().CopyFrom(files.file[0])
    with pytest.raises(Invalid, match="duplicate_file"):
        types.register(files.SerializeToString())
    attachments = types.attachments(tool.spec)
    receiving = quic.ProtobufTypes(trust={"station": [key]})
    with pytest.raises(Invalid, match="not_trusted"):
        receiving.learn("another", {"contract": tool.spec, "descriptors": attachments})
    bad = {**attachments[0], "file_descriptor_set": base64.b64encode(b"fake").decode()}
    with pytest.raises(Invalid, match="digest_mismatch"):
        receiving.learn("station", {"contract": tool.spec, "descriptors": [bad]})
    with pytest.raises(Invalid, match="unexpected_descriptor"):
        receiving.learn("station", {"contract": {}, "descriptors": attachments})
    assert not receiving.ready(tool.spec)
    assert key == sha256(artifact().SerializeToString()).hexdigest()


async def test_discover_pin_and_call_with_streamed_results_and_two_way_events(
    tmp_path, definitions
):
    types, schema, key = definitions
    visits = []

    async def inspect(ctx, data):
        visits.append(data)
        await ctx.accepted("accepted")
        await ctx.running({"steps": [3, 1]})
        return {"name": data["name"], "direction": "NORTH"}

    spec = {
        "name": "route",
        "description": "read route",
        "revision": "3",
        "input_schema": schema,
        "update": {"mode": "snapshot", "schema": schema},
        "output_schema": schema,
    }

    mixed = {**spec, "name": "another", "input_schema": {"type": "object"}}

    def event(direction):
        return Event(
            dict(
                name="map",
                description="map change",
                direction=direction,
                revision="1",
                schema=schema,
            )
        )

    server = Router(
        [
            Credential("station", "s", frozenset(("traveller", "unknown"))),
            Credential("traveller", "v", frozenset(["station"])),
            Credential("unknown", "u", frozenset(["station"])),
        ]
    )
    cert, private = quic.local_certificate(tmp_path)
    async with (
        asyncio.timeout(15),
        quic.listen(
            server, "127.0.0.1", 0, tls=quic.ServerTLS(cert, private), encoding="pb1"
        ) as port,
    ):
        target = quic.Target("127.0.0.1", port, cert)
        learned = quic.ProtobufTypes(trust={"station": [key]})
        async with (
            quic.Client(
                target,
                identity="station",
                token="s",
                encoding="pb1",
                types=types,
                tools=[Tool(spec, inspect), Tool(mixed, inspect)],
                events=[event("emits"), event("accepts")],
            ) as station,
            quic.Client(target, identity="unknown", token="u", encoding="pb1") as untrusted,
        ):
            await untrusted.list_capabilities("station")
            for name in ("route", "another"):
                with pytest.raises(Invalid, match="descriptor_not_trusted"):
                    await untrusted.call("station", name, "3", "read", {})
            assert not visits
            async with quic.Client(
                target, identity="traveller", token="v", encoding="pb1", types=learned
            ) as first:
                listed = (await first.list_capabilities("station"))["tools"]
                assert sorted(listed, key=lambda s: s["name"]) == [mixed, spec]
                assert not learned.ready(spec)
                receipt = await first.start_action(
                    "station", "route", "3", "read", {"name": "灯塔"}
                )
                observed = [o async for o in receipt]
                assert [o["status"] for o in observed] == ["accepted", "running", "completed"]
                assert observed[1]["data"] == {"steps": [3, 1]}
                assert observed[2]["data"] == {"direction": "NORTH", "name": "灯塔"}
                assert visits == [{"name": "灯塔"}]
                assert learned.ready(spec)
            async with quic.Client(
                target,
                identity="traveller",
                token="v",
                encoding="pb1",
                types=learned,
                events=[event("accepts"), event("emits")],
            ) as second:
                await second.emit_event("station", "map", "1", {"offset": -1})
                assert (await station.next_event()).content["data"] == {"offset": -1}
                await station.emit_event("traveller", "map", "1", {"port": 9})
                assert (await second.next_event()).content["data"] == {"port": 9}


async def test_one_field_budget_covers_the_envelope_and_the_packed_payload(definitions):
    types, schema, _ = definitions
    # Valid in isolation. With the enclosing action outcome this exceeds 100,000.
    report = {"steps": [1] * 99998}
    assert types.pack(schema["protobuf"], report)
    with closing(sqlite3.connect(":memory:")) as db:
        db.execute("CREATE TABLE visits (sender TEXT)")

        def record(ctx, _):
            db.execute("INSERT INTO visits VALUES (?)", (ctx.sender,))
            return report

        spec = dict(
            name="visit",
            description="log visit",
            revision="1",
            input_schema={"type": "object"},
            output_schema=schema,
        )
        owner = quic.Client(
            quic.Target("localhost", 1),
            identity="station",
            token="s",
            encoding="pb1",
            types=types,
            db=db,
            tools=[Tool(spec, record, atomic=True)],
        )
        action = Packet.create(
            "reader",
            "station",
            "message",
            "action",
            dict(action_id="k", name="visit", revision="1", intent="log", params={}),
        )
        results = []

        async def sent(item):
            results.append(item)

        for _ in range(2):
            await owner.executor.run(
                action, sent, validate=lambda item: owner._validate_outcome(action, item)
            )
        assert results[0]["status"] == "failed"
        assert results[0] == results[1]
        assert db.execute("SELECT * FROM visits").fetchall() == []
