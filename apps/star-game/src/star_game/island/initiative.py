"""An invitation is private. Only the construction and its progress are public."""

from typing import Literal

from pydantic import Field
from star_world_protocol import Payload

from .entities import Identifier, Record


class Preference(Payload):
    kind = "resident.suggestions.v1"
    enabled: bool


class Answer(Payload):
    kind = "resident.review.v1"
    invitation: Identifier
    accept: bool


class Read(Payload):
    kind = "link.proposals.v1"


class Proposal(Record):
    id: Identifier
    resident: Identifier
    site: Identifier
    name: str
    materials: str
    expires: int = Field(ge=0)
    status: Literal["pending", "approved"]


class Inbox(Record):
    enabled: list[Identifier]
    proposal: Proposal | None


class Suggest(Payload):
    kind = "project.suggest.v1"
    permit: Identifier
    site: Identifier


class Open(Payload):
    kind = "project.open.v1"
    invitation: Identifier
