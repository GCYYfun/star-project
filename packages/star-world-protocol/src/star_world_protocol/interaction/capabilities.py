"""Version-pinned capabilities and offline-only Draft 2020-12 business validators."""

from collections import OrderedDict
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from functools import lru_cache

from jsonschema import Draft202012Validator
from jsonschema.exceptions import SchemaError
from referencing import Registry

from .codec import TEXT, Invalid, contract, dumps, loads, require, schemas, type_reference


@lru_cache(maxsize=384)
def _validator(raw):
    schema = loads(raw)
    try:
        Draft202012Validator.check_schema(schema)
        # No implicit network/file access, including when a peer supplies $ref.
        return Draft202012Validator(schema, registry=Registry())
    except (SchemaError, ValueError, RecursionError, TypeError):
        raise Invalid("invalid_schema") from None


def check(data, schema):
    # Native fields are validated against an isolated descriptor pool by pb1,
    # before dispatch and on each outgoing wire projection.
    if type_reference(schema):
        require(isinstance(data, dict), "data_schema_mismatch")
        return
    try:
        valid = _validator(dumps(schema, canonical=True)).is_valid(data)
    except Invalid:
        raise
    except Exception:
        raise Invalid("invalid_schema") from None
    require(valid, "data_schema_mismatch")


def check_outcome(item, tool):
    status = item["status"]
    if status == "completed":
        check(item["data"], tool.get("output_schema", TEXT))
    elif status == "running":
        check(item["data"], tool.get("update", {}).get("schema", TEXT))


@dataclass(frozen=True)
class Tool:
    spec: dict
    handle: Callable
    atomic: bool = False


@dataclass(frozen=True)
class Event:
    spec: dict
    handle: Callable | None = None


def key_of(item, *, native=False):
    return contract(item, "event" if "direction" in item else "tool", native=native)


class Catalog:
    """The same selector key always denotes the same contract for a given owner."""

    def __init__(
        self,
        tools: Iterable[Tool] = (),
        events: Iterable[Event] = (),
        *,
        native=False,
        visible: Callable[[str, Tool | Event], bool] | None = None,
    ):
        self.visible = visible
        self.has_native = False
        self.bindings = {}
        self.specs = {"tools": [], "events": []}
        for group, bindings in (("tool", tools), ("event", events)):
            for binding in bindings:
                spec = loads(dumps(binding.spec))
                key = contract(spec, group, native=native)
                require(key not in self.bindings, "duplicate_capability")
                if group == "tool":
                    require(callable(binding.handle), "invalid_handler")
                if group == "event" and spec["direction"] == "emits":
                    require(binding.handle is None, "invalid_handler")
                for schema in schemas(spec):
                    if type_reference(schema):
                        self.has_native = True
                    else:
                        _validator(dumps(schema, canonical=True))
                self.bindings[key] = (
                    Tool(spec, binding.handle, binding.atomic)
                    if group == "tool"
                    else Event(spec, binding.handle)
                )
                self.specs[group + "s"].append(spec)

    def binding(self, kind, name, revision, direction=None):
        entry = self.bindings.get((kind, name, revision, direction))
        require(entry is not None, "capability_not_found")
        return entry

    def respond(self, c: dict, *, sender: str | None = None) -> dict:
        """Filter discovery only. Execution still needs the provider's current authorization."""

        def allowed(entry: Tool | Event) -> bool:
            return self.visible is None or (sender is not None and self.visible(sender, entry))

        if c["method"] == "list":
            if self.visible is None:
                return {"output": self.specs}
            output = {"tools": [], "events": []}
            for (kind, *_), entry in self.bindings.items():
                if allowed(entry):
                    output[kind + "s"].append(entry.spec)
            return {"output": output}
        try:
            entry = self.binding(**c["input"])
            require(allowed(entry), "capability_not_found")
            return {"output": {"contract": entry.spec}}
        except Invalid:
            return {
                "error": {
                    "code": "capability_not_found",
                    "message": "No such capability or revision.",
                }
            }


class RemoteCatalog:
    def __init__(self, limit=256, *, native=False):
        self.native = native
        self.limit = limit
        self._cache = OrderedDict()

    def find(self, peer, kind, name, revision, direction=None):
        key = (peer, kind, name, revision, direction)
        if key in self._cache:
            self._cache.move_to_end(key)
            return loads(self._cache[key])

    def learn(self, peer, selection, output):
        if selection:
            require("contract" in output, "mismatched_capability")
            c = output["contract"]
            require(
                key_of(c, native=self.native)
                == (
                    selection["kind"],
                    selection["name"],
                    selection["revision"],
                    selection.get("direction"),
                ),
                "mismatched_capability",
            )
            items = [c]
        else:
            require("tools" in output and "events" in output, "mismatched_capability")
            items = output["tools"] + output["events"]
        entries = {
            (peer, *key_of(item, native=self.native)): dumps(item, canonical=True) for item in items
        }
        for key, raw in entries.items():
            require(self._cache.get(key, raw) == raw, "revision_conflict")
        self._cache.update(entries)
        while len(self._cache) > self.limit:
            self._cache.popitem(last=False)
