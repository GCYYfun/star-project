"""A single read of a resident's current, private work, with no human identifiers."""

from typing import TYPE_CHECKING

from pydantic import BaseModel, ConfigDict
from star_game import api, journey, now_ms
from star_world_protocol import Operation, Payload, RejectAction

from .cast import POSITIONS
from .expedition import Offer
from .proposals import Initiative

if TYPE_CHECKING:
    from .island import IslandService


class ReadDuties(Payload):
    kind = "resident.duties.v2"


class Duties(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, frozen=True)
    assignment: str | None
    can_call: bool
    invitation: Offer | None
    outing: journey.Brief | None
    initiative: Initiative


DUTIES = Operation.of(ReadDuties, Duties, "Read the caller's assigned projects and opportunities.")
RESERVED = (DUTIES, api.CHOOSE, api.CHECK_IN, api.SUGGEST, api.OPEN)


def duties(island: "IslandService", actor: str) -> Duties:
    if actor not in POSITIONS:
        raise RejectAction("无权读取其他角色的待办。")
    parties = island.parties
    project = next(iter(parties.assignments(actor)), None)
    trip = island.guides.routes.brief(actor, island.online(), now_ms())
    invite = parties.invitation(actor)
    # Respect an existing promise. An approved proposal stays in the queue.
    idle = not any((project, trip, invite))
    return Duties(
        assignment=project,
        can_call=bool(project and parties.pending_call(actor, project)),
        invitation=invite,
        outing=trip,
        initiative=island.proposals.opportunity(actor) if idle else Initiative(),
    )
