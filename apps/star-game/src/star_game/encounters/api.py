"""Scene and conversation operations on the world peer. Speech is never a DM."""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field
from star_world_protocol import Operation, Payload, Receipt, Topic

from ..island import Route

type Key = Annotated[str, Field(pattern=r"^[a-zA-Z0-9._-]{1,128}$")]
type Policy = Literal["default", "mute", "decline"]
type Mode = Literal["nearby", "pair"]
type Revision = Annotated[int, Field(ge=1, le=2**53 - 1)]


class Record(BaseModel):
    model_config = ConfigDict(strict=True, frozen=True, extra="forbid")


class Read(Payload):
    kind = "scene.read.v1"


class Exit(Payload):
    kind = "scene.exit.v1"


class Approach(Payload):
    kind = "scene.approach.v1"
    actor_id: Key


class Filter(Payload):
    kind = "scene.filter.v1"
    actor_id: Key
    policy: Policy


class Itinerary(Record):
    ticket: str
    route: Route


class Visit(Itinerary):
    actor_id: str
    state: Literal["travelling", "arrived", "missed", "cancelled"]


class Participant(Record):
    actor_id: str
    name: str
    role: Literal["agent", "human"]
    appearance: Literal["resident", "traveler", "player"]
    route: Route
    actions: list[str]
    policy: Policy


class View(Record):
    world_id: str
    self_actor_id: str
    version: int
    actors: list[Participant]
    visit: Visit | None


class Open(Payload):
    kind = "talk.open.v1"
    mode: Mode
    actor_id: Key | None = None


class Reference(Payload):
    conversation_id: Key
    revision: Revision


class Decide(Reference):
    kind = "talk.decide.v1"
    accept: bool


class Leave(Reference):
    kind = "talk.leave.v1"


class State(Payload):
    kind = "talk.state.v1"


class Conversation(Record):
    conversation_id: str
    revision: int
    mode: Mode
    state: Literal["open", "pending", "active", "declined", "left", "expired"]
    actor_id: str
    incoming: bool
    encounter_id: str | None
    expires_at: int


class Conversations(Record):
    items: list[Conversation]


class Say(Reference):
    kind = "talk.say.v1"
    text: str = Field(min_length=1, max_length=240)


class Heard(Say):
    kind = "talk.heard.v1"
    actor_id: Key
    position: Revision
    expires_at: int


READ = Operation.of(Read, View, "See current bodies and interactions available to me.")
APPROACH = Operation.of(Approach, Itinerary, "Approach a current body without granting consent.")
FILTER = Operation.of(Filter, Receipt, "Mute nearby speech or decline invitations from a body.")
EXIT = Operation.of(Exit, Receipt, "Leave the scene and end temporary conversations.")
OPEN = Operation.of(Open, Conversation, "Join nearby speech or invite a nearby participant.")
DECIDE = Operation.of(Decide, Conversation, "Accept or decline one invitation.")
LEAVE = Operation.of(Leave, Conversation, "End one conversation.")
STATE = Operation.of(State, Conversations, "Read my current conversations and pending invitations.")
SAY = Topic.of(Say, "Submit one utterance to the nearby channel.")
HEARD = Topic.of(Heard, "An audible utterance for this body, referencing its source.")
OPERATIONS = (READ, APPROACH, FILTER, EXIT, OPEN, DECIDE, LEAVE, STATE)
