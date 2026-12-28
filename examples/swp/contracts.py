"""Shared business vocabulary. No addresses, credentials, instance state or SDK handlers."""

from pydantic import Field
from star_world_protocol import Operation, Payload, Topic


class Read(Payload):
    kind = "beacon.read.v1"


class Light(Payload):
    kind = "beacon.light.v1"
    level: int = Field(ge=1, le=10)


class State(Payload):
    kind = "beacon.changed.v1"
    level: int = Field(ge=0, le=10)
    revision: int = Field(ge=0)


class Task(Payload):
    kind = "guide.request.v1"
    level: int = Field(ge=1, le=10)


class Report(Payload):
    kind = "guide.report.v1"
    state: State
    text: str = Field(min_length=1)
    world_action: str = Field(min_length=1)
    world_event: str = Field(min_length=1)


READ = Operation.of(Read, State, "Read the beacon state.")
LIGHT = Operation.of(Light, State, "Set the beacon intensity as the authorized operator.")
CHANGED = Topic.of(State, "The beacon changed after a successful operation.")
REQUEST = Operation.of(Task, Report, "Ask the guide to light the beacon.")
REPORT = Topic.of(Report, "Private report from the guide to the requester.")
