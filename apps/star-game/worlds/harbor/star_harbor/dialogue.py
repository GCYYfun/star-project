"""Natural-language decisions at the boundary of the harbor example."""

from collections.abc import Awaitable, Callable
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field
from star_model import ChoiceRequest, Echo, Message, Model, ModelError, Request

type Intent = Literal["locate", "watch", "cancel"]


class Decision(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    action: Literal[
        "answer",
        "locate",
        "watch",
        "cancel",
        "help_bridge",
        "help_shelter",
        "help_beacon",
        "explore",
    ]
    reply: str
    failed: bool = False


class Conversation(BaseModel):
    # Only recent direct conversation for this character, never the other contact's transcript.
    turns: list[Message] = Field(default_factory=list)


def local_action(text: str) -> Intent | None:
    if any(word in text for word in ("提醒", "叫我", "通知我")):
        if any(word in text for word in ("取消", "不要", "别", "不用", "停止", "关闭")):
            return "cancel"
        return "watch"
    if any(
        word in text
        for word in ("船", "港", "码头", "灯塔", "守塔人", "停在", "在哪", "哪里", "到了")
    ):
        return "locate"
    return None


_OPTIONS = {
    "answer": "普通对话、问候、写作、翻译、算术、回忆，或仅在讨论、假设、举例、引用其他操作。",
    "locate": "正在询问星渡号、港口渡船的实际位置、到港情况或停靠码头，可能请助手联系守塔人。",
    "watch": "明确委托在星渡号或港口渡船靠岸时提醒用户。",
    "cancel": "明确要求取消已经委托的船到通知。",
}


_INVITATIONS = {
    "explore": "明确邀请当前同伴一起探险、带路或选择探险目的地。回顾见闻或询问玩法不算邀请。",
    "help_bridge": "明确邀请当前同伴一起修建北湾栈桥。询问进度或做法不算邀请。",
    "help_shelter": "明确邀请当前同伴一起建造海岸小屋。询问进度或做法不算邀请。",
    "help_beacon": "明确邀请当前同伴一起建造星光台。询问进度或做法不算邀请。",
}


def local_invitation(text: str) -> str | None:
    if any(
        w in text
        for w in (
            "不",
            "别",
            "怎么",
            "进度",
            "何时",
            "完成",
            "好了吗",
            "如果",
            "假设",
            "翻译",
            "引用",
            "记得",
            "之前",
            "上次",
            "回忆",
            "刚才",
            "取消",
            "假如",
        )
    ):
        return None
    if not any(w in text for w in ("一起", "帮我", "请你", "搭把手", "帮忙")):
        return None
    tasks = {
        "explore": ("去探险", "探险吧", "去探索", "探索吧", "一起探险", "一起探索"),
        "help_bridge": ("修桥", "建桥", "修栈桥", "建栈桥", "建北湾栈桥"),
        "help_shelter": ("建小屋", "盖房", "建造海岸小屋", "建海岸小屋"),
        "help_beacon": ("建星光台", "建造星光台"),
    }
    return next((action for action, words in tasks.items() if any(w in text for w in words)), None)


_SURVEY = {"survey": "正在询问岛上工程进展、栈桥、小屋、星光台的建造状态或营地目前有哪些物资。"}


def route_request(
    text: str, channel: str = "link", *, construction=False, survey=False
) -> ChoiceRequest:
    return ChoiceRequest(
        text=text,
        instructions=("用户在星港对话。" if channel == "game" else "用户在 Star Link 对话。")
        + "请判断当前实际诉求。只有明确的请求才选择对应操作。歧义、引用、回忆、翻译和无关问题选择 answer。询问进度不代表邀请建造。",
        choices={
            **_OPTIONS,
            **(_INVITATIONS if construction else {}),
            **(_SURVEY if survey else {}),
        },
    )


async def decide(
    model: Model,
    memory: Conversation,
    role: str,
    question: str,
    *,
    offline: str,
    channel: str = "link",
    construction: bool = False,
    survey: Callable[[Request], Awaitable[str]] | None = None,
) -> Decision:
    read_island = False
    try:
        if model.decisions is not None:
            choice = await model.decide(
                route_request(
                    question, channel, construction=construction, survey=survey is not None
                )
            )
            if choice.value == "explore" and choice.confidence < 0.7:
                return Decision(
                    action="answer", reply="想和我一起探险吗？你也可以直接点「结伴探险」。"
                )
            if choice.value.startswith("help_") and choice.confidence < 0.7:
                return Decision(
                    action="answer", reply="你是想邀请我一起建造吗？可以在工程旁直接邀请我。"
                )
            if choice.value == "survey":
                read_island = True
            elif choice.value != "answer":
                return Decision(action=choice.value, reply="")
        elif survey and any(
            word in question
            for word in ("工程", "共建", "物资", "营地", "库存", "修桥", "栈桥", "小屋", "星光台")
        ):
            read_island = True
        else:
            if construction and (invitation := local_invitation(question)):
                return Decision(action=invitation, reply="")
            action = (
                None
                if any(
                    k in question
                    for k in (
                        "记得",
                        "记住",
                        "河灯",
                        "刚才",
                        "暗号",
                        "探险",
                        "探索",
                        "线索",
                        "发现",
                    )
                )
                else local_action(question)
            )
            if action:
                return Decision(action=action, reply="")
            if isinstance(model.provider, Echo):
                return Decision(action="answer", reply=offline)

        prompt = (
            role
            + "除非用户另有要求，请用简洁的中文回答。不要声称已执行操作、修改权限或编造港口事实。"
        )
        if read_island:
            prompt += "请先通过工具向守塔人查证。只根据回信说明当前进度和缺少的材料，未开工与施工中要区分。"
        user = Message(role="user", content=question)
        request = Request(
            messages=(Message(role="system", content=prompt), *memory.turns, user),
            max_tokens=1024,
        )
        response = (
            await survey(request) if read_island and survey else await model.generate(request)
        )
        reply = response.strip()[:4096]
        if not reply:
            raise ModelError("empty_answer")
    except ModelError as exc:
        reason = {
            "upstream_http_401": "模型认证失败，请检查服务端密钥。",
            "upstream_http_429": "模型请求受限，请检查额度或稍后重试。",
            "query_unavailable": "暂时没能向守塔人核实岛上情况。",
            "model_refusal": "模型拒绝了本次请求。",
        }.get(str(exc), "模型请求未完成，请稍后重试。")
        return Decision(action="answer", reply=reason + "本次未执行操作。", failed=True)
    memory.turns = [*memory.turns[-4:], user, Message(role="assistant", content=reply)]
    return Decision(action="answer", reply=reply)
