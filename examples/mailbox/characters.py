"""Only this composition knows how the Game and Link identities relate."""

from pydantic import ValidationError
from star_agent.mailbox import Send
from star_game import Arrival, Dusk, LightLamp, Promise, Watch
from star_harbor.dialogue import Conversation, Intent, decide
from star_link import Permission, QueryStatus, Status, Text
from star_model import Echo, Model
from star_world_protocol import Envelope, Payload

WORLD, KEEPER, PLAYER = "world", "keeper", "player"
LINK, ASSISTANT = "link", "assistant"
SHIP, PIER = "星渡号", "东三号码头"


class ReportRequest(Payload):
    kind = "port.report-request.v1"
    action: Intent


class Report(Payload):
    kind = "port.report.v1"
    text: str


class KeeperMemory(Conversation):
    enabled: bool = False
    waiting_for: str | None = None
    last_arrival: Arrival | None = None
    promised_arrival: Arrival | None = None

    def public_report(self) -> str:
        if self.last_arrival is None:
            return f"{SHIP} 还在海上。"
        return f"{self.last_arrival.ship} 最近一次停靠在{self.last_arrival.pier}。"

    def request(self, action: Intent, ship: str = SHIP) -> str:
        if action == "cancel":
            self.waiting_for = None
            return "已取消这次到港提醒。"
        if action == "watch":
            if not self.enabled:
                return "请先在 Star Link 打开到港提醒，再托我留意渡船。"
            self.waiting_for = ship
            return f"我会留意{ship}，靠岸时通过 Star Link 联系你。"
        return self.public_report()


class AssistantMemory(Conversation):
    last_report: str | None = None


def world_event(state: KeeperMemory, event: Envelope) -> list[Send]:
    if event.kind == Dusk.kind:
        return [Send(WORLD, LightLamp(day=event.decode(Dusk).day))]
    if event.kind == Arrival.kind:
        arrival = event.decode(Arrival)
        state.last_arrival = arrival
        if state.enabled and state.waiting_for == arrival.ship:
            state.waiting_for = None
            state.promised_arrival = arrival
            return [Send(LINK, Text(text=f"你等的{arrival.ship}到港了。我刚看见它靠岸。"))]
    return []


async def link_event(state: KeeperMemory, event: Envelope, model: Model) -> list[Send]:
    if event.kind == Permission.kind:
        state.enabled = event.decode(Permission).enabled
        if not state.enabled:
            state.waiting_for = None
        return [Send(LINK, Status(enabled=state.enabled))]
    if event.kind == QueryStatus.kind:
        event.decode(QueryStatus)
        return [Send(LINK, Status(enabled=state.enabled))]
    if event.kind != Text.kind:
        return []
    decision = await decide(
        model,
        state,
        f"你是星港的守塔人。{state.public_report()}",
        event.decode(Text).text,
        offline="我正在灯塔值守。你可以问我渡船的位置，或者托我到港时提醒你。",
    )
    if decision.action == "locate" and state.promised_arrival:
        arrival = state.promised_arrival
        answer = f"你等的{arrival.ship}停在{arrival.pier}。"
    elif decision.action != "answer":
        answer = state.request(decision.action)
    else:
        answer = decision.reply
    return [Send(LINK, Text(text=answer))]


async def keeper(state: KeeperMemory, event: Envelope, model: Model) -> list[Send]:
    # A valid outer envelope does not imply a valid application payload.
    try:
        if event.sender == WORLD:
            return world_event(state, event)
        if event.sender == PLAYER and event.kind == Watch.kind:
            ship = event.decode(Watch).ship
            return [Send(PLAYER, Promise(text=state.request("watch", ship)))]
        if event.sender == LINK:
            return await link_event(state, event, model)
        if event.sender == ASSISTANT and event.kind == ReportRequest.kind:
            action = event.decode(ReportRequest).action
            return [Send(ASSISTANT, Report(text=state.request(action)))]
    except ValidationError:
        return []
    return []


async def assistant(state: AssistantMemory, event: Envelope, model: Model) -> list[Send]:
    try:
        if event.sender == KEEPER and event.kind == Report.kind:
            state.last_report = event.decode(Report).text
            return [Send(LINK, Text(text="守塔人回信了。" + state.last_report))]
        if event.sender != LINK or event.kind != Text.kind:
            return []
        question = event.decode(Text).text
    except ValidationError:
        return []
    if (
        isinstance(model.provider, Echo)
        and state.last_report
        and ("刚才说" in question or "再说一遍" in question)
    ):
        return [Send(LINK, Text(text="上次守塔人说，" + state.last_report))]
    decision = await decide(
        model,
        state,
        f"你是用户的个人助手，可以委托星港守塔人。守塔人上一次回复为「{state.last_report or '暂无'}」。",
        question,
        offline="我可以替你向守塔人打听渡船的最新位置。",
    )
    if decision.action != "answer":
        return [Send(KEEPER, ReportRequest(action=decision.action))]
    return [Send(LINK, Text(text=decision.reply))]
