"""Field numbers of the published SWP 0.4 pb1 profile, independent of Python package names."""

import base64

from ...interaction.codec import DRAFT, require, type_reference
from .values import DATA, EMPTY, OBJECT, TEXT, VALUE, native
from .wire import RAW, STRING, UINT, enum, record


def _schema(item):
    if "type" in item:
        value = item["type"]
        ref = {
            "protobuf": {"full_name": value["name"], "descriptor_set_sha256": value["digest"].hex()}
        }
        type_reference(ref)
        return ref
    definition = item["json"]
    require(not type_reference(definition["document"]), "representation_mismatch")
    require(definition.get("dialect", DRAFT) == DRAFT, "unsupported_schema_dialect")
    return definition["document"]


def _representation(document):
    if ref := type_reference(document):
        return {
            "type": {
                "name": ref["full_name"],
                "digest": bytes.fromhex(ref["descriptor_set_sha256"]),
            }
        }
    return {"json": {"document": document}}


JSON = record({1: ("document", VALUE), 2: ("dialect", STRING)}, optional=("dialect",))
TYPE = record({1: ("name", STRING), 2: ("digest", RAW)})
SCHEMA = record({1: ("json", JSON), 2: ("type", TYPE)}, oneof=("json", "type")).mapped(
    _representation, _schema
)
ERROR = record(
    {1: ("code", STRING), 2: ("message", STRING), 3: ("details", OBJECT)},
    optional=("details",),
    extensible=True,
)
REQUEST = record(
    {1: ("request_id", STRING), 2: ("method", STRING), 3: ("input", DATA)}, extensible=True
)
RESPONSE = record(
    {1: ("request_id", STRING), 2: ("output", DATA), 3: ("error", ERROR)},
    oneof=("output", "error"),
    extensible=True,
)
NOTICE = record({1: ("event", STRING), 2: ("data", DATA)}, extensible=True)
ROUTE_ERROR = record(
    {
        1: ("related_envelope_id", STRING),
        2: ("delivery", enum("not_forwarded", "unknown")),
        3: ("error", ERROR),
    },
    extensible=True,
)

ACTION = record(
    {1: ("action_id", STRING), 2: ("name", STRING), 3: ("params", DATA), 4: ("intent", STRING)},
    optional=("intent",),
    extensible=True,
)
OUTCOME = record(
    {
        1: ("outcome_id", STRING),
        2: ("refs", STRING),
        3: ("status", enum("accepted", "running", "completed", "rejected", "failed", "cancelled")),
        4: ("sequence", UINT),
        5: ("data", DATA),
    },
    repeated=("refs",),
    extensible=True,
)
REFS = record({1: ("ids", STRING)}, repeated=("ids",)).mapped(
    lambda refs: {"ids": refs}, lambda item: item["ids"]
)
EVENT = record(
    {1: ("event_id", STRING), 2: ("name", STRING), 3: ("data", DATA), 4: ("refs", REFS)},
    optional=("refs",),
    extensible=True,
)

_PUBLIC = {1: ("request", REQUEST), 2: ("response", RESPONSE), 3: ("notice", NOTICE)}
EXCHANGE = record(_PUBLIC, oneof=("request", "response", "notice"), extensible=True)
SYSTEM = record(
    {**_PUBLIC, 4: ("route_error", ROUTE_ERROR)},
    oneof=("request", "response", "notice", "route_error"),
    extensible=True,
)
BUSINESS = record(
    {1: ("action", ACTION), 2: ("outcome", OUTCOME), 3: ("event", EVENT)},
    oneof=("action", "outcome", "event"),
    extensible=True,
)

CLIENT = record(
    {1: ("type", STRING), 2: ("name", STRING), 3: ("description", STRING)},
    optional=("name", "description"),
)
CONNECT = record(
    {1: ("versions", STRING), 2: ("client", CLIENT), 3: ("token", STRING)}, repeated=("versions",)
)
DIRECTION = enum("emits", "accepts")
GET = record(
    {
        1: ("kind", enum("tool", "event")),
        2: ("name", STRING),
        3: ("revision", STRING),
        4: ("direction", DIRECTION),
    },
    optional=("direction",),
)
UPDATE = record(
    {1: ("mode", enum("delta", "snapshot")), 2: ("schema", SCHEMA)}, optional=("schema",)
)
_DESC = {1: ("name", STRING), 2: ("revision", STRING), 3: ("description", STRING)}
TOOL = record(
    {**_DESC, 4: ("input_schema", SCHEMA), 5: ("output_schema", SCHEMA), 6: ("update", UPDATE)},
    optional=("output_schema", "update"),
)
TOPIC = record({**_DESC, 4: ("direction", DIRECTION), 5: ("schema", SCHEMA)}, optional=("schema",))
CATALOG = record({1: ("tools", TOOL), 2: ("events", TOPIC)}, repeated=("tools", "events"))


WATCH_ID = record({1: ("watch_id", STRING)})
BASELINE = record(
    {1: ("watch_id", STRING), 2: ("version", UINT), 3: ("tools", TOOL), 4: ("events", TOPIC)},
    repeated=("tools", "events"),
)
TOOL_REF = record({1: ("name", STRING), 2: ("revision", STRING)})
EVENT_REF = record({1: ("name", STRING), 2: ("revision", STRING), 3: ("direction", DIRECTION)})
REMOVED = record({1: ("tools", TOOL_REF), 2: ("events", EVENT_REF)}, repeated=("tools", "events"))
CHANGED = record(
    {
        1: ("watch_id", STRING),
        2: ("base_version", UINT),
        3: ("version", UINT),
        4: ("added", CATALOG),
        5: ("removed", REMOVED),
    }
)
CAPABILITY = record(
    {**_PUBLIC, 4: ("changed", CHANGED)},
    oneof=("request", "response", "notice", "changed"),
    extensible=True,
)
_HEADER = {1: ("id", STRING), 2: ("sender", STRING), 3: ("recipient", STRING)}
INTERACTION = record(
    {
        **_HEADER,
        4: ("timestamp", UINT),
        10: ("system", SYSTEM),
        11: ("capability", CAPABILITY),
        12: ("message", BUSINESS),
    },
    optional=("timestamp",),
    oneof=("system", "capability", "message"),
    extensible=True,
)
OBSERVATION = record(
    {**_HEADER, 10: ("observe", EXCHANGE), 11: ("debug", EXCHANGE)},
    oneof=("observe", "debug"),
    extensible=True,
    reserved=(4,),
)


def _selected(item):
    result = {"contract": item["event"] if "event" in item else item["tool"]}
    if item["descriptors"]:
        result["descriptors"] = item["descriptors"]
    return result


ARTIFACT = record(
    {
        1: ("sha256", RAW.mapped(bytes.fromhex, bytes.hex)),
        2: (
            "file_descriptor_set",
            RAW.mapped(
                lambda data: base64.b64decode(data, validate=True),
                lambda raw: base64.b64encode(raw).decode(),
            ),
        ),
    }
)
SELECTED = record(
    {1: ("tool", TOOL), 2: ("event", TOPIC), 3: ("descriptors", ARTIFACT)},
    oneof=("tool", "event"),
    repeated=("descriptors",),
).mapped(
    lambda output: {
        "event" if "direction" in output["contract"] else "tool": output["contract"],
        "descriptors": output.get("descriptors", []),
    },
    _selected,
)

LOG = record({1: ("time_unix_ms", UINT), 2: ("kind", STRING), 3: ("data", native(TEXT))})
BATCH = record({1: ("source_instance", STRING), 2: ("records", LOG)}, repeated=("records",))
RECORDS = record(
    {1: ("source_instance", STRING), 2: ("records", LOG), 3: ("subscription_id", STRING)},
    repeated=("records",),
    optional=("subscription_id",),
)
METHODS = {
    ("system", "connect"): (CONNECT, record({1: ("version", STRING)})),
    ("system", "join"): (record({1: ("client", CLIENT)}), record({1: ("introduction", STRING)})),
    ("system", "leave"): (EMPTY, EMPTY),
    ("system", "close"): (EMPTY, EMPTY),
    ("capability", "list"): (EMPTY, CATALOG),
    ("capability", "get"): (GET, SELECTED),
    ("capability", "watch"): (WATCH_ID, BASELINE),
    ("capability", "unwatch"): (WATCH_ID, WATCH_ID),
    ("observe", "authenticate"): (record({1: ("token", STRING)}), EMPTY),
    ("observe", "telemetry.upload"): (BATCH, record({1: ("accepted", UINT)})),
    ("observe", "runtime.snapshot"): (
        record({1: ("target_instance", STRING)}),
        record({1: ("target_instance", STRING), 2: ("state", STRING)}),
    ),
    ("observe", "records.subscribe"): (
        record({1: ("source_instance", STRING)}),
        record({1: ("subscription_id", STRING)}),
    ),
    ("observe", "records.unsubscribe"): (record({1: ("subscription_id", STRING)}), EMPTY),
    ("observe", "records.query"): (
        record({1: ("source_instance", STRING), 2: ("limit", UINT)}),
        record({1: ("records", LOG)}, repeated=("records",)),
    ),
}
NOTICES = {
    ("system", "closing"): record({1: ("reason", STRING)}, optional=("reason",)),
    ("observe", "records"): RECORDS,
    ("observe", "runtime.state"): record({1: ("source_instance", STRING), 2: ("state", STRING)}),
}
