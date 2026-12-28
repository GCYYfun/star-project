"""Select the public profile and grant internal commands to individual providers."""

from hashlib import sha256

from star_game import Arrival, Dusk, HarborView, LightLamp
from star_game import api as game
from star_link import api as link
from star_world_protocol import (
    Catalog,
    Envelope,
    Executor,
    Operation,
    Receipt,
    RejectAction,
    Topic,
)

from .access import INBOX
from .cast import (
    ASSISTANT,
    FERRYMAN,
    KEEPER,
    WORLD,
    AnswerHelp,
    Ask,
    CheckBeacon,
    Coordinate,
    Reply,
    Sighting,
)
from .commands import submit
from .expedition import Cooperate
from .inbox import OVERVIEW, PrivateInbox, portal
from .insight import JOURNAL, read_plans
from .meetings import Visitor
from .port import SharedLight
from .survey import SURVEY
from .views import Activity

HELP = Operation.of(
    Cooperate, Receipt, "Invite a linked resident to help with a planned construction."
)
ACTIVITY = Topic.of(Activity, "Public actions of residents, without human conversation data.")

COMPANION = (
    link.MEET,
    link.CONTACT,
    link.SAY,
    HELP,
    game.INVITE,
    game.WITHDRAW,
    game.SUGGESTIONS,
    game.REVIEW,
)
PUBLIC = {
    WORLD: (game.JOIN, game.MOVE, game.LANTERN),
    ASSISTANT: (link.SAY,),
    KEEPER: (*COMPANION, link.PERMISSION, game.REMINDER),
    FERRYMAN: COMPANION,
}
INTERNAL = {
    WORLD: {LightLamp: {KEEPER}},
    KEEPER: {
        Visitor: {WORLD},
        Dusk: {WORLD},
        Arrival: {WORLD},
        SharedLight: {WORLD},
        Ask: {ASSISTANT},
        Coordinate: {FERRYMAN},
        AnswerHelp: {FERRYMAN},
        CheckBeacon: {FERRYMAN},
        Sighting: {FERRYMAN},
    },
    FERRYMAN: {
        Visitor: {WORLD},
        Arrival: {WORLD},
        SharedLight: {WORLD},
        CheckBeacon: {KEEPER},
        Sighting: {KEEPER},
        Coordinate: {KEEPER},
        AnswerHelp: {KEEPER},
    },
    ASSISTANT: {Reply: {KEEPER}},
}


def subscriptions():
    return {
        channel: [topic.spec("accepts") for topic in topics]
        for channel, topics in {
            "link": [link.CHANGED],
            "game": [link.CHANGED, game.HARBOR],
            "island": [link.CHANGED, game.HARBOR, game.SCENE],
            "activity": [ACTIVITY],
        }.items()
    }


def local_id(key: str) -> str:
    # SWP allows arbitrary IDs. Journal keys use a smaller local alphabet.
    return sha256(key.encode()).hexdigest()


def bind(society, actor, operation, allowed=None):
    def execute(ctx, content):
        if allowed is not None:
            if ctx.sender not in allowed:
                raise RejectAction("仅允许已授权的内部角色。")
            origin = ctx.sender
        else:
            member = society.accounts.viewers().get(ctx.sender)
            if not member:
                raise RejectAction("请先以玩家或 Agent 身份接入。")
            origin = member.owner
        try:
            event = Envelope.create(origin, actor, content).model_copy(
                update={"id": local_id(ctx.id)}
            )
            if allowed is not None:
                society.signals.receive(event)
            else:
                error = submit(society, member, event)
                if error:
                    raise RejectAction(error)
                if society.ac and content.kind == game.JOIN.request.kind:
                    society.ac.roster.enter(ctx.sender)
                society.accounts.notify(origin)
                if member.channel == "game":
                    society.accounts.world_changed.set()
        except ValueError:
            raise RejectAction("请检查昵称、消息或操作内容。") from None
        return Receipt(text="ok")

    return operation.bind(execute, atomic=True)


def build_executor(society, actor):
    if society.link_only:

        def overview(ctx, _):
            return portal(society.ac.roster.human(ctx.sender).key)

        return society.ac.human_executor(INBOX, [OVERVIEW.bind(overview)], [link.CHANGED.emits()])
    public = PUBLIC.get(actor, ())
    internal = INTERNAL.get(actor, {})
    if not society.residents:
        public = (game.JOIN, game.MOVE) if actor == WORLD else ()
        internal = {}
    tools = [bind(society, actor, op) for op in public]
    for body, allowed in internal.items():
        operation = Operation.of(body, Receipt, "Authorized inter-peer command.")
        tools.append(bind(society, actor, operation, allowed))
    events = []
    if actor in society.inhabitants.minds:

        def journal(ctx, _):
            if ctx.sender not in society.accounts.viewers():
                raise RejectAction("请先连接游戏或 Star Link。")
            return read_plans(society.inhabitants.minds[actor])

        tools.append(JOURNAL.bind(journal))
    if actor == KEEPER:
        tools.append(SURVEY.bind(society.report.inspect))
    if actor == WORLD:
        events.extend([game.HARBOR.emits(), game.SCENE.emits()])
        tools.extend(society.island.tools())
        tools.append(game.OBSERVE.bind(lambda _ctx, _: HarborView(**society.snapshot())))
    if actor == INBOX:
        events.extend([ACTIVITY.emits(), link.CHANGED.emits()])

        tools.extend(PrivateInbox(society).tools())
    if society.ac and actor in (WORLD, INBOX):
        return society.ac.human_executor(actor, tools, events)
    return Executor(Catalog(tools, events), society.db, max_records=4096)
