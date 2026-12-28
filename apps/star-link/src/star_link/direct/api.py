"""SWP tools for a two-party, consent-based thread. No request takes an author or recipient."""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field
from star_world_protocol import Operation, Payload, Receipt

type Key = Annotated[str, Field(pattern=r"^[a-zA-Z0-9._-]{1,128}$")]
type Position = Annotated[int, Field(ge=1, le=2**53 - 1)]
type Limit = Annotated[int, Field(ge=1, le=50)]
type Decision = Literal["request", "cancel", "decline", "accept", "remove", "block", "unblock"]


class Record(BaseModel):
    model_config = ConfigDict(strict=True, frozen=True, extra="forbid")


class Open(Payload):
    kind = "dm.open.v1"
    encounter_id: Key


class Thread(Payload):
    thread_id: Key
    revision: Position


class Access(Record):
    thread_id: str
    revision: int
    state: Literal["temporary", "pending", "linked", "removed", "blocked"]


class Decide(Thread):
    kind = "contact.set.v1"
    decision: Decision


class Grant(Thread):
    kind = "contact.grant.v1"
    scope: Literal["proactive"]
    enabled: bool


class ListContacts(Payload):
    kind = "contact.list.v1"
    cursor: Key | None = None
    limit: Limit = 30


class Contact(Access):
    name: str
    agent: bool
    online: bool
    actions: list[str]
    proactive: bool
    latest: int
    unread: int


class Contacts(Record):
    items: list[Contact]
    next_cursor: str | None


class Append(Thread):
    kind = "dm.append.v1"
    send_id: Key
    text: str = Field(min_length=1, max_length=2000)
    reply_to: Key | None = None


class Saved(Record):
    message_id: str
    position: int
    committed_at: int


class Lookup(Payload):
    kind = "dm.lookup.v1"
    thread_id: Key
    send_id: Key


class Result(Record):
    receipt: Saved | None


class History(Thread):
    kind = "dm.history.v1"
    before: Position | None = None
    limit: Limit = 30


class Message(Saved):
    thread_id: str
    author_id: Literal["self", "other"]
    text: str
    reply_to: str | None


class Page(Record):
    items: list[Message]
    before: int | None


class Read(Thread):
    kind = "dm.read.v1"
    position: Position


class Sync(Payload):
    kind = "inbox.sync.v1"
    cursor: Key | None = None
    limit: Limit = 30


class Change(Record):
    thread_id: str
    revision: int
    kind: Literal["contact", "message", "revoked"]
    position: int | None


class Changes(Record):
    changes: list[Change]
    next_cursor: str
    more: bool


class Ack(Payload):
    kind = "inbox.ack.v1"
    cursor: Key


OPEN = Operation.of(Open, Access, "Open one thread for a currently accepted encounter.")
DECIDE = Operation.of(Decide, Access, "Decide a contact request, remove or block a contact.")
GRANT = Operation.of(Grant, Access, "Change my permission for proactive messages.")
LIST = Operation.of(ListContacts, Contacts, "List my currently accessible conversations.")
APPEND = Operation.of(Append, Saved, "Commit my message once, even after reconnecting.")
LOOKUP = Operation.of(Lookup, Result, "Check a submission using my original send ID.")
HISTORY = Operation.of(History, Page, "Read one page in the currently authorized range.")
READ = Operation.of(Read, Receipt, "Mark the visible thread read up to one position.")
SYNC = Operation.of(Sync, Changes, "Read ordered references. Fetch content under current grants.")
ACK = Operation.of(Ack, Receipt, "Acknowledge a contiguous page for this consumer only.")
OPERATIONS = (OPEN, DECIDE, GRANT, LIST, APPEND, LOOKUP, HISTORY, READ, SYNC, ACK)
