"""Portable pb1 fixed types. Only the names below are local to the descriptor.

Tag numbers, alternatives, scalar representations and repetition come directly
from the wire layouts. A new unnamed layout must fail export instead of silently
changing the interpretation of a field.
"""

from dataclasses import dataclass

from google.protobuf.descriptor_pb2 import FieldDescriptorProto as Field
from google.protobuf.descriptor_pb2 import FileDescriptorProto, FileDescriptorSet

from . import layouts as pb
from . import values
from .wire import Codec, Layout

_PACKAGE = "star.swp.v04"
_FILE = "swp.proto"


@dataclass(frozen=True, slots=True)
class ProtobufContract:
    source: str
    descriptor_set: bytes
    bindings: dict


def _title(key: str) -> str:
    return "".join(word.title() for word in key.split("."))


def _names():
    names: dict[Layout, str] = {}

    def register(codec: Codec, name: str) -> str:
        if not isinstance(codec.shape, Layout):
            raise TypeError(f"Missing message layout for {name}")
        return _PACKAGE + "." + names.setdefault(codec.shape, name)

    for module, symbols in (
        (values, "VALUE PAIR OBJECT ARRAY DATA TEXT EMPTY"),
        (
            pb,
            "JSON TYPE SCHEMA ERROR REQUEST RESPONSE NOTICE ROUTE_ERROR ACTION OUTCOME REFS "
            "TOOL_REF EVENT_REF REMOVED CHANGED CAPABILITY EVENT EXCHANGE SYSTEM BUSINESS CLIENT TOOL TOPIC UPDATE ARTIFACT LOG",
        ),
    ):
        for key in symbols.split():
            register(getattr(module, key), _title(key.replace("_", ".")))
    interaction = register(pb.INTERACTION, "InteractionEnvelope")
    observation = register(pb.OBSERVATION, "ObservationEnvelope")
    methods = {}
    for (family, method), (request, response) in pb.METHODS.items():
        key = f"{family}.{method}"
        methods[key] = {
            "input": register(request, _title(key) + "Input"),
            "output": register(response, _title(key) + "Output"),
        }
    notices = {}
    for (family, event), layout in pb.NOTICES.items():
        key = f"{family}.{event}"
        notices[key] = register(layout, _title(key) + "Notice")
    return names, {
        "interaction": interaction,
        "observation": observation,
        "methods": methods,
        "notices": notices,
        "default_text": register(values.TEXT, "Text"),
    }


def _describe(source: FileDescriptorProto, names: dict[Layout, str]):
    for layout, name in names.items():
        msg = source.message_type.add(name=name)
        if layout.oneof:
            msg.oneof_decl.add(name="body")
        for reserved in layout.reserved:
            msg.reserved_range.add(start=reserved, end=reserved + 1)
        # Keep ordinary fields before the oneof in both the .proto and descriptor.
        for number, key, codec in sorted(layout.fields, key=lambda item: item[1] in layout.oneof):
            first, *tail = key.split("_")
            json_name = first + "".join(word.title() for word in tail)
            field = msg.field.add(
                name=key, json_name=json_name, number=number, label=Field.LABEL_OPTIONAL
            )
            shape = codec.shape
            if isinstance(shape, tuple):
                enum = msg.enum_type.add(name=key.title() + "Value")
                field.type = Field.TYPE_ENUM
                field.type_name = f".{_PACKAGE}.{name}.{enum.name}"
                for code, choice in enumerate(("unspecified", *shape)):
                    enum.value.add(name=f"{key}_{choice}".upper(), number=code)
            elif isinstance(shape, Layout) or shape == "Value":
                # The back edge from an array or object to Value is recursive.
                target = names[shape] if isinstance(shape, Layout) else shape
                field.type = Field.TYPE_MESSAGE
                field.type_name = f".{_PACKAGE}.{target}"
            else:
                field.type = Field.Type.Value("TYPE_" + shape.upper())

            if key in layout.repeated:
                field.label = Field.LABEL_REPEATED
            elif key in layout.oneof:
                field.oneof_index = 0
            elif field.type != Field.TYPE_MESSAGE:
                # Proto3 optional scalars are represented by a synthetic oneof.
                # Zero sequence numbers and empty bytes must survive serialization.
                field.proto3_optional = True
                field.oneof_index = len(msg.oneof_decl)
                msg.oneof_decl.add(name="_" + key)


def _field(field) -> str:
    prefix = (
        "repeated "
        if field.label == Field.LABEL_REPEATED
        else ("optional " if field.proto3_optional else "")
    )
    typ = field.type_name.rsplit(".", 1)[-1] or Field.Type.Name(field.type)[5:].lower()
    return f"{prefix}{typ} {field.name} = {field.number};"


def _render(source: FileDescriptorProto) -> str:
    lines = ['syntax = "proto3";', "", f"package {source.package};"]
    for msg in source.message_type:
        lines += ["", f"message {msg.name} {{"]
        for interval in msg.reserved_range:
            lines.append(f"  reserved {interval.start};")
        for enum in msg.enum_type:
            lines.append(f"  enum {enum.name} {{")
            lines.extend(f"    {item.name} = {item.number};" for item in enum.value)
            lines.append("  }")
        choice = []
        for field in msg.field:
            if field.HasField("oneof_index") and not field.proto3_optional:
                choice.append(f"    {_field(field)}")
            else:
                lines.append(f"  {_field(field)}")
        if choice:
            lines += ["  oneof body {", *choice, "  }"]
        lines.append("}")
    return "\n".join(lines) + "\n"


def protobuf_contract() -> ProtobufContract:
    """Generate a proto3 file, a FileDescriptorSet, and the request/notice binding index."""
    names, bindings = _names()
    descriptors = FileDescriptorSet()
    source = descriptors.file.add(name=_FILE, package=_PACKAGE, syntax="proto3")
    _describe(source, names)
    return ProtobufContract(
        _render(source), descriptors.SerializeToString(deterministic=True), bindings
    )
