"""Private queries use the owner of the calling session, never an owner supplied by a peer."""

from typing import TYPE_CHECKING

from star_game import api as game
from star_game import initiative, journey, now_ms
from star_link import api
from star_world_protocol import Operation, Payload, Receipt, RejectAction

from .cast import ASSISTANT, KEEPER, ROLES
from .meetings import Meeting
from .views import Activity, Profile, Record

if TYPE_CHECKING:
    from .society import Society


class ReadProfile(Payload):
    kind = "link.profile.v1"


PROFILE = Operation.of(ReadProfile, Profile, "Read my contacts and recent private conversations.")


class ReadOverview(Payload):
    kind = "link.overview.v1"


class Overview(Record):
    profile: Profile
    meeting: Meeting | None
    journey: journey.Journey | None
    invitations: initiative.Inbox


OVERVIEW = Operation.of(
    ReadOverview, Overview, "Read my profile, expedition and construction invitations together."
)


def portal(owner: str) -> Overview:
    """Link-only deployment has no island state or legacy residents to project."""
    return Overview(
        profile=Profile(
            activity=Activity(updated=now_ms(), decisions={}, works=[], residents={}),
            id=owner,
            name="",
            x=0.5,
            position=None,
            pack=None,
            discoveries={},
            commitments=[],
            contacts=[],
            lines=[],
            older={},
            pending=[],
            model="",
            decision_model=None,
        ),
        meeting=None,
        journey=None,
        invitations=initiative.Inbox(enabled=[], proposal=None),
    )


def migrate_notes(society: "Society"):
    """Move the former single entry once, within the surrounding transaction."""
    old = "玩家请你记住的话"
    db = society.db
    for user, contact, text in db.execute(
        "SELECT owner,contact,content FROM memories WHERE fact=?", (old,)
    ).fetchall():
        if society.directory.notes.save(user, contact, text):
            db.execute(
                "DELETE FROM memories WHERE owner=? AND contact=? AND fact=?", (user, contact, old)
            )


class PrivateInbox:
    def __init__(self, society: "Society"):
        self.society = society
        self.book = society.directory

    def owner(self, ctx):
        member = self.society.accounts.viewers().get(ctx.sender)
        if not member:
            raise RejectAction("无权读取会话。")
        return member.owner

    def overview(self, ctx, _):
        # These synchronous projections share the database's single event-loop owner.
        owner = self.owner(ctx)
        island = self.society.island
        return Overview(
            profile=self.society.views.profile(owner),
            meeting=island.meetings.read(owner, ctx.sender),
            journey=island.guides.routes.current(owner),
            invitations=island.proposals.read(owner),
        )

    def history(self, ctx, query):
        try:
            return self.book.page(self.owner(ctx), query)
        except ValueError:
            raise RejectAction("无法读取更早的会话。") from None

    def remember(self, ctx, query):
        user = self.owner(ctx)
        contact = query.contact
        if contact not in ROLES or (
            contact not in (ASSISTANT, KEEPER) and not self.book.relation(user, contact).linked
        ):
            raise RejectAction("请先添加这位联系人。")
        if not query.text.strip():
            raise RejectAction("记忆内容不能为空。")
        if not self.book.notes.save(user, contact, query.text):
            raise RejectAction("这位联系人的记忆已满，请先移除一条。")
        self.society.accounts.notify(user)
        return Receipt(text="已保存。")

    def forget(self, ctx, query):
        user = self.owner(ctx)
        if self.society.db.execute(
            "SELECT 1 FROM pending WHERE owner=? AND actor=?", (user, query.contact)
        ).fetchone():
            raise RejectAction("对方正在回信，请稍后再移除。")
        if not self.book.notes.forget(user, query.contact, query.note_id):
            raise RejectAction("这条记忆已不存在。")
        self.society.accounts.notify(user)
        return Receipt(text="已移除。")

    def tools(self):
        if not self.society.residents:
            return [
                OVERVIEW.bind(self.overview),
                PROFILE.bind(lambda ctx, _: self.society.views.profile(self.owner(ctx))),
            ]
        return [
            OVERVIEW.bind(self.overview),
            api.HISTORY.bind(self.history),
            game.PROPOSALS.bind(lambda ctx, _: self.society.island.proposals.read(self.owner(ctx))),
            game.JOURNEY.bind(
                lambda ctx, _: journey.RouteView(
                    journey=self.society.island.guides.routes.current(self.owner(ctx))
                )
            ),
            api.NOTES.bind(lambda ctx, query: self.book.notes.read(self.owner(ctx), query.contact)),
            api.REMEMBER.bind(self.remember, atomic=True),
            api.FORGET.bind(self.forget, atomic=True),
            PROFILE.bind(lambda ctx, _: self.society.views.profile(self.owner(ctx))),
        ]
