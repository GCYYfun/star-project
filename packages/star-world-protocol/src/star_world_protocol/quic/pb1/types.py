"""An instance-scoped store of explicitly pinned proto3 message artifacts."""

import base64
import re
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from hashlib import sha256

from google.protobuf import descriptor_pool, json_format, message_factory
from google.protobuf.descriptor import FieldDescriptor as Field
from google.protobuf.descriptor_pb2 import FileDescriptorSet
from google.protobuf.message import DecodeError

from ...interaction.codec import MAX_BYTES, Invalid, dumps, require, schemas, type_reference
from .validation import validate
from .wire import Budget


@dataclass(frozen=True, slots=True)
class _Artifact:
    raw: bytes
    pool: descriptor_pool.DescriptorPool


def _build(raw: bytes) -> _Artifact:
    require(0 < len(raw) <= 256 * 1024, "invalid_artifact_size")
    validate(raw, FileDescriptorSet.DESCRIPTOR, Budget(fields=30000))
    files = FileDescriptorSet.FromString(raw).file
    require(0 < len(files) <= 32, "file_limit")
    pending = {file.name: file for file in files}
    require("" not in pending and len(pending) == len(files), "duplicate_file")
    messages = 0
    fields = 0
    for file in files:
        require(
            file.syntax == "proto3" and not file.extension and not file.weak_dependency,
            "unsupported_descriptor",
        )
        require(not file.package.startswith("google.protobuf"), "reserved_type")
        require(set(file.dependency) <= pending.keys(), "missing_dependency")
        messages += len(file.enum_type)
        stack = list(file.message_type)
        while stack:
            message = stack.pop()
            require(not message.extension and not message.extension_range, "unsupported_descriptor")
            messages += 1 + len(message.enum_type)
            fields += len(message.field)
            stack.extend(message.nested_type)
    require(messages <= 512 and fields <= 4096, "descriptor_limit")
    pool = descriptor_pool.DescriptorPool()
    while pending:
        ready = [f for f in pending.values() if pending.keys().isdisjoint(f.dependency)]
        require(ready, "dependency_cycle")
        for file in ready:
            pool.Add(file)
            del pending[file.name]
    return _Artifact(raw, pool)


def _references(spec: dict):
    for schema in schemas(spec):
        if ref := type_reference(schema):
            yield ref


def _scalar(field, value):
    if field.type == Field.TYPE_MESSAGE:
        _logical(field.message_type, value)
    elif field.type == Field.TYPE_BOOL:
        require(type(value) is bool)
    elif field.type == Field.TYPE_ENUM:
        require(isinstance(value, str) and value in field.enum_type.values_by_name, "unknown_enum")
    elif field.type == Field.TYPE_STRING:
        require(isinstance(value, str))
    elif field.type == Field.TYPE_BYTES:
        require(
            isinstance(value, str)
            and base64.b64encode(base64.b64decode(value, validate=True)).decode() == value
        )
    elif field.type in (Field.TYPE_FLOAT, Field.TYPE_DOUBLE):
        require(type(value) in (int, float))
    elif field.type in (
        Field.TYPE_INT64,
        Field.TYPE_UINT64,
        Field.TYPE_SINT64,
        Field.TYPE_FIXED64,
        Field.TYPE_SFIXED64,
    ):
        require(isinstance(value, str) and re.fullmatch(r"0|-?[1-9][0-9]{0,19}", value))
    else:
        require(type(value) is int)


def _logical(descriptor, data):
    # ParseDict also accepts JSON aliases, nulls and several coercions. Restrict
    # it to the public SDK representation before constructing a dynamic message.
    require(isinstance(data, dict))
    for name, value in data.items():
        field = descriptor.fields_by_name.get(name)
        require(field is not None, "unknown_field")
        if not field.is_repeated:
            _scalar(field, value)
        elif field.message_type and field.message_type.GetOptions().map_entry:
            require(isinstance(value, dict), "expected_map")
            key, item = field.message_type.fields
            for k, v in value.items():
                if key.type == Field.TYPE_BOOL:
                    require(k in ("true", "false"))
                elif key.type != Field.TYPE_STRING:
                    require(re.fullmatch(r"0|-?[1-9][0-9]{0,19}", k))
                _scalar(item, v)
        else:
            require(isinstance(value, list), "expected_array")
            for item in value:
                _scalar(field, item)


class ProtobufTypes:
    """Only provisioned bytes or allowlisted (peer, hash) pairs may create types.

    A peer can supply a missing artifact as part of capability.get. Registration
    never loads a module, invokes protoc, opens a file, or consults a global pool.
    """

    def __init__(self, *, publish: bool = False, trust: Mapping[str, Iterable[str]] | None = None):
        self._authorized = {peer: frozenset(digests) for peer, digests in (trust or {}).items()}
        self._artifacts: dict[str, _Artifact] = {}
        self._published: set[str] = set()
        self._publish = publish

    def register(self, descriptor_set: bytes) -> str:
        require(type(descriptor_set) is bytes, "expected_descriptor_set")
        digest = sha256(descriptor_set).hexdigest()
        self._install({digest: descriptor_set})
        if self._publish:
            self._published.add(digest)
        return digest

    def _install(self, items: dict[str, bytes]):
        missing = {k: v for k, v in items.items() if k not in self._artifacts}
        require(len(missing) + len(self._artifacts) <= 16, "artifact_limit")
        try:
            ready = {k: _build(raw) for k, raw in missing.items()}
        except Invalid:
            raise
        except (ValueError, KeyError, OverflowError, TypeError, DecodeError, RecursionError):
            raise Invalid("invalid_descriptor") from None
        self._artifacts.update(ready)

    def reference(self, name: str, digest: str) -> dict:
        schema = {"protobuf": {"full_name": name, "descriptor_set_sha256": digest}}
        self._lookup(type_reference(schema))
        return schema

    def _lookup(self, ref):
        digest = ref["descriptor_set_sha256"]
        require(digest in self._artifacts, "missing_descriptor")
        pool = self._artifacts[digest].pool
        try:
            message = pool.FindMessageTypeByName(ref["full_name"])
        except KeyError:
            raise Invalid("unknown_type") from None
        require(not message.GetOptions().map_entry, "invalid_root_type")
        return pool, message

    def ready(self, spec: dict) -> bool:
        for ref in _references(spec):
            if ref["descriptor_set_sha256"] not in self._artifacts:
                return False
            self._lookup(ref)
        return True

    def attachments(self, spec: dict) -> list[dict]:
        required = {ref["descriptor_set_sha256"] for ref in _references(spec)}
        return [
            {
                "sha256": key,
                "file_descriptor_set": base64.b64encode(self._artifacts[key].raw).decode(),
            }
            for key in sorted(required & self._published)
        ]

    def learn(self, peer: str, output: dict):
        required = {ref["descriptor_set_sha256"] for ref in _references(output["contract"])}
        supplied = {}
        for artifact in output.get("descriptors", ()):
            key = artifact["sha256"]
            require(key in required and key not in supplied, "unexpected_descriptor")
            raw = base64.b64decode(artifact["file_descriptor_set"], validate=True)
            require(sha256(raw).hexdigest() == key, "descriptor_digest_mismatch")
            require(
                key in self._artifacts or key in self._authorized.get(peer, ()),
                "descriptor_not_trusted",
            )
            supplied[key] = raw
        self._install(supplied)

    def pack(self, ref, data: dict) -> bytes:
        pool, descriptor = self._lookup(ref)
        dumps(data)
        try:
            _logical(descriptor, data)
            message = message_factory.GetMessageClass(descriptor)()
            json_format.ParseDict(data, message, descriptor_pool=pool, max_recursion_depth=64)
            raw = message.SerializeToString(deterministic=True)
            require(len(raw) <= MAX_BYTES, "message_too_large")
            validate(raw, descriptor, Budget())
            return raw
        except Invalid:
            raise
        except (ValueError, OverflowError, TypeError, RecursionError, json_format.ParseError):
            raise Invalid("data_schema_mismatch") from None

    def unpack(self, ref, raw: bytes, *, budget: Budget | None = None) -> dict:
        pool, descriptor = self._lookup(ref)
        try:
            validate(raw, descriptor, budget or Budget())
            message = message_factory.GetMessageClass(descriptor).FromString(raw)
            data = json_format.MessageToDict(
                message, preserving_proto_field_name=True, descriptor_pool=pool
            )
            dumps(data)
            return data
        except Invalid:
            raise
        except (ValueError, OverflowError, TypeError, RecursionError, DecodeError):
            raise Invalid("data_schema_mismatch") from None
