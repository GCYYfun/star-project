"""Assistant → keeper → world. Only a summary of public facts crosses back."""

from typing import TYPE_CHECKING, Literal

from star_agent import Query, ReadTools
from star_game import Player, Scene, describe
from star_model import Echo, ModelError, Request
from star_world_protocol import Invalid, Operation, Payload, Receipt, RejectAction, RemoteError

from .cast import ASSISTANT, KEEPER, WORLD

if TYPE_CHECKING:
    from .society import Society


class Survey(Payload):
    kind = "resident.survey.v1"
    topic: Literal["bridge", "shelter", "beacon", "camp", "all"]


SURVEY = Operation.of(
    Survey,
    Receipt,
    "Ask the lighthouse keeper about current island conditions. Select bridge for 北湾栈桥, shelter for 海岸小屋, beacon for 星光台, camp for 营地库存, or all for an overview.",
)


def bulletin(scene: Scene, request: Survey) -> str:
    sites = {s.id: s for s in scene.sites}
    observations = []
    for key, project in scene.projects.items():
        if request.topic not in ("all", key):
            continue
        name = sites[key].name
        if project.completed:
            state = "已完工"
        elif project.planned:
            state = f"施工中，还缺{describe(project.remaining)}"
        else:
            access = (
                "要先修好栈桥。"
                if sites[key].north and not scene.projects["bridge"].completed
                else ""
            )
            state = f"还没开工。{access}需要{describe(project.need)}"
        observations.append(f"{name}{state}。")
    if request.topic in ("all", "camp"):
        supplies = describe(scene.stores)
        observations.append(f"营地有{supplies}。" if supplies else "营地目前还没有储备。")
    return "".join(observations)


class IslandReport:
    def __init__(self, society: "Society"):
        self.society = society
        self.reader = ReadTools(
            ASSISTANT,
            [Query("island_status", KEEPER, SURVEY, lambda report: report.text)],
            max_calls=3,
            timeout=8,
        )

    async def inspect(self, ctx, request: Survey):
        if ctx.sender != ASSISTANT:
            raise RejectAction("仅限个人助手查询。")
        try:
            keeper = self.society.peers.clients[KEEPER]
            view = await Player(keeper, WORLD).look()
        except (KeyError, Invalid, RemoteError, ConnectionError, TimeoutError):
            raise RejectAction("暂时联系不上岛上。") from None
        return Receipt(text=bulletin(view, request))

    async def ask(self, request: Request) -> str:
        model = self.society.model
        try:
            peer = self.society.peers.clients[ASSISTANT]
            if isinstance(model.provider, Echo):
                report = await SURVEY.invoke(
                    peer, KEEPER, Survey(topic="all"), intent="read island progress"
                )
                return "守塔人刚确认了。" + report.text
            return await self.reader.answer(model, peer, request, required=True)
        except (KeyError, Invalid, RemoteError, ConnectionError, TimeoutError):
            raise ModelError("query_unavailable") from None
