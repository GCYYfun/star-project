"""Versioned capabilities of a shared island. No ambient sockets or global identities."""

from dataclasses import dataclass

from pydantic import BaseModel, ConfigDict
from star_world_protocol import Interaction, Operation, Payload, Receipt, Topic

from .island import Change, Perception, Route, Scene, Use, Walk, initiative, journey
from .residents import HarborView, Join, Lantern, Move, Reminder


class Sense(Payload):
    kind = "world.sense.v1"


class Observe(Payload):
    kind = "world.observe.v1"


class Look(Payload):
    kind = "world.look.v1"


class Approach(Payload):
    kind = "world.approach.v1"
    resident: str


class Reading(Perception):
    day: int
    lit: bool


class Motion(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, frozen=True)
    text: str
    route: Route


class Visit(Motion):
    ticket: str


APPROACH = Operation.of(Approach, Visit, "Walk to a resident and request a greeting on arrival.")
JOIN = Operation.of(Join, Receipt, "Join the harbor under the authenticated identity.")
MOVE = Operation.of(Move, Receipt, "Move on the harbor promenade.")
LANTERN = Operation.of(Lantern, Receipt, "Launch a river lantern with a resident.")
REMINDER = Operation.of(Reminder, Receipt, "Ask the keeper for a ferry reminder.")
OBSERVE = Operation.of(Observe, HarborView, "Read public harbor state.")
LOOK = Operation.of(Look, Scene, "Read the public island projection, including before spawning.")
SENSE = Operation.of(Sense, Reading, "Read my inventory, island and navigation signal.")
WALK = Operation.of(Walk, Motion, "Walk to a site, actor or coordinate, steer or stop.")
USE = Operation.of(Use, Change, "Gather, rest, eat, inspect, supply, plan or build at a site.")

INVITE = Operation.of(
    journey.Invite, Receipt, "Invite a linked guide to choose an exploration route."
)
WITHDRAW = Operation.of(journey.Withdraw, Receipt, "Withdraw this exploration invitation.")
JOURNEY = Operation.of(journey.ReadJourney, journey.RouteView, "Read my active outing.")
CHOOSE = Operation.of(
    journey.ChooseRoute, Receipt, "Choose a site as the invited guide, or decline."
)
CHECK_IN = Operation.of(
    journey.CheckIn, Receipt, "Confirm the guide's arrival or send a remote report."
)

SUGGESTIONS = Operation.of(
    initiative.Preference, Receipt, "Enable or revoke this resident's project invitations."
)
REVIEW = Operation.of(
    initiative.Answer, Receipt, "Accept, decline or withdraw consent for one project."
)
PROPOSALS = Operation.of(initiative.Read, initiative.Inbox, "Read my project invitation.")
SUGGEST = Operation.of(
    initiative.Suggest, Receipt, "Ask a willing visitor to start a joint project."
)
OPEN = Operation.of(initiative.Open, Change, "Start the exact approved project on site.")

HARBOR = Topic.of(HarborView, "Public harbor projection without private conversations.")
SCENE = Topic.of(Scene, "Island actors, paths, resources and construction progress.")


@dataclass(frozen=True, slots=True)
class Player:
    """Use after transport admission. A QUIC client first joins via system.join."""

    peer: Interaction
    world: str = "world"

    async def join(self, name: str, *, action_id: str | None = None) -> Receipt:
        return await JOIN.invoke(
            self.peer, self.world, Join(name=name), intent="enter world", action_id=action_id
        )

    async def observe(self) -> HarborView:
        return await OBSERVE.invoke(self.peer, self.world, Observe(), intent="read public harbor")

    async def look(self) -> Scene:
        return await LOOK.invoke(self.peer, self.world, Look(), intent="read public scene")

    async def sense(self) -> Reading:
        return await SENSE.invoke(self.peer, self.world, Sense(), intent="sense surroundings")

    async def approach(self, resident: str, *, action_id: str | None = None) -> Visit:
        return await APPROACH.invoke(
            self.peer,
            self.world,
            Approach(resident=resident),
            intent="meet on arrival",
            action_id=action_id,
        )

    async def walk(self, target: Walk, *, action_id: str | None = None) -> Motion:
        return await WALK.invoke(
            self.peer, self.world, target, intent="navigate island", action_id=action_id
        )

    async def use(self, action: Use, *, action_id: str | None = None) -> Change:
        return await USE.invoke(
            self.peer, self.world, action, intent=action.verb, action_id=action_id
        )

    async def invite(self, guide: str, *, action_id: str | None = None) -> Receipt:
        return await INVITE.invoke(
            self.peer, guide, journey.Invite(), intent="invite guide", action_id=action_id
        )

    async def outing(self, inbox: str = "inbox") -> journey.Journey | None:
        view = await JOURNEY.invoke(
            self.peer, inbox, journey.ReadJourney(), intent="read my journey"
        )
        return view.journey

    async def withdraw(self, trip: journey.Journey, *, action_id: str | None = None) -> Receipt:
        return await WITHDRAW.invoke(
            self.peer,
            trip.guide,
            journey.Withdraw(journey=trip.id),
            intent="withdraw invitation",
            action_id=action_id,
        )

    async def suggestions(
        self, resident: str, *, enabled: bool, action_id: str | None = None
    ) -> Receipt:
        return await SUGGESTIONS.invoke(
            self.peer,
            resident,
            initiative.Preference(enabled=enabled),
            intent="change invitation preference",
            action_id=action_id,
        )

    async def proposals(self, inbox: str = "inbox") -> initiative.Inbox:
        return await PROPOSALS.invoke(
            self.peer, inbox, initiative.Read(), intent="read my proposals"
        )

    async def review(
        self, proposal: initiative.Proposal, *, accept: bool, action_id: str | None = None
    ) -> Receipt:
        return await REVIEW.invoke(
            self.peer,
            proposal.resident,
            initiative.Answer(invitation=proposal.id, accept=accept),
            intent="review one invitation",
            action_id=action_id,
        )
