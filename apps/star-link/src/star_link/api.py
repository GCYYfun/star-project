"""Private messaging and contact tools, usable from either game or portal sessions."""

from dataclasses import dataclass

from star_world_protocol import Interaction, Operation, Receipt, Topic

from .contact import Permission
from .notes import Forget, Notes, ReadNotes, Remember
from .relationships import Changed, ContactChange, Meet, Say
from .timeline import History, Page

SAY = Operation.of(Say, Receipt, "Store a private message. A reply may arrive later.")
MEET = Operation.of(Meet, Receipt, "Meet a resident in the game.")
CONTACT = Operation.of(ContactChange, Receipt, "Add or remove a contact after meeting.")
PERMISSION = Operation.of(Permission, Receipt, "Grant or withdraw permission for arrival notices.")
HISTORY = Operation.of(History, Page, "Read my conversation with one contact, before a cursor.")
NOTES = Operation.of(ReadNotes, Notes, "Read my saved notes for a contact.")
REMEMBER = Operation.of(Remember, Receipt, "Remember an explicit private note for this contact.")
FORGET = Operation.of(
    Forget, Receipt, "Forget one note and exclude earlier chat from future prompts."
)
CHANGED = Topic.of(Changed, "Refresh the authenticated timeline.")


@dataclass(frozen=True, slots=True)
class Contacts:
    """A successful say confirms durable submission. Query history for later replies."""

    peer: Interaction
    inbox: str = "inbox"

    async def meet(self, resident: str, *, action_id: str | None = None) -> Receipt:
        return await MEET.invoke(
            self.peer, resident, Meet(), intent="meet in person", action_id=action_id
        )

    async def link(self, resident: str, linked: bool, *, action_id: str | None = None) -> Receipt:
        return await CONTACT.invoke(
            self.peer,
            resident,
            ContactChange(linked=linked),
            intent="update contact",
            action_id=action_id,
        )

    async def say(self, resident: str, text: str, *, action_id: str | None = None) -> Receipt:
        return await SAY.invoke(
            self.peer, resident, Say(text=text), intent="send message", action_id=action_id
        )

    async def notes(self, resident: str) -> Notes:
        return await NOTES.invoke(
            self.peer, self.inbox, ReadNotes(contact=resident), intent="read my notes"
        )

    async def remember(self, resident: str, text: str, *, action_id: str | None = None) -> Receipt:
        return await REMEMBER.invoke(
            self.peer,
            self.inbox,
            Remember(contact=resident, text=text),
            intent="remember a private note",
            action_id=action_id,
        )

    async def forget(self, resident: str, note_id: str, *, action_id: str | None = None) -> Receipt:
        return await FORGET.invoke(
            self.peer,
            self.inbox,
            Forget(contact=resident, note_id=note_id),
            intent="forget a private note",
            action_id=action_id,
        )

    async def history(self, resident: str, *, before: str | None = None, limit: int = 20) -> Page:
        return await HISTORY.invoke(
            self.peer,
            self.inbox,
            History(contact=resident, before=before, limit=limit),
            intent="read my messages",
        )
