"""Correlate queued conversations, assistant delegations and human grants."""

from typing import TYPE_CHECKING

from star_agent import Failure, Job
from star_game import now_ms
from star_link import Say
from star_world_protocol import Envelope

from .access import Member
from .cast import ASSISTANT, KEEPER, POSITIONS, SHIP, Ask, ChatJob, Reply
from .conversation import converse

if TYPE_CHECKING:
    from .society import Society


class Chats:
    def __init__(self, app: "Society"):
        self.app = app
        self.db = app.db
        self.directory = app.directory
        self.port = app.port
        self.accounts = app.accounts
        self.agendas = app.agendas

    def enqueue(self, member: Member, actor: str, say: Say) -> str:
        owner, channel = member.owner, member.channel
        if not say.text.strip():
            return "消息不能为空。"
        if say.opt_in and actor in (ASSISTANT, KEEPER):
            self.permission(owner, KEEPER, True)
        if not self.db.execute(
            "INSERT OR IGNORE INTO pending(owner,actor) VALUES(?,?)", (owner, actor)
        ).rowcount:
            return "对方正在回信，请稍候。"
        key = self.directory.append(owner, actor, say.text, channel, mine=True)
        self.db.execute(
            "UPDATE pending SET line_id=? WHERE owner=? AND actor=?", (key, owner, actor)
        )
        self.agendas[actor].schedule(
            key, f"chat.{owner}", ChatJob(owner=owner, text=say.text, source=channel, line_id=key)
        )
        return ""

    def permission(self, owner, actor, enabled):
        self.directory.update(owner, actor, enabled=enabled)
        if actor == KEEPER and not enabled:
            self.db.execute("DELETE FROM watches WHERE owner=?", (owner,))

    def request(self, owner, action):
        if action == "watch":
            if not self.directory.relation(owner, KEEPER).enabled:
                return "请先在 Star Link 打开到港提醒，或在码头直接点「委托守塔人」。"
            self.db.execute(
                "INSERT OR REPLACE INTO watches VALUES(?,?)", (owner, self.port.place.day - 1)
            )
            return f"我会留意{SHIP}，靠岸时通过 Star Link 联系你。"
        if action == "cancel":
            self.db.execute("DELETE FROM watches WHERE owner=?", (owner,))
            return "已取消这次到港提醒。"
        return self.port.ship_status()

    def finish(self, owner, actor, text, source):
        self.db.execute("DELETE FROM pending WHERE owner=? AND actor=?", (owner, actor))
        self.directory.append(owner, actor, text, source)
        self.accounts.notify(owner)

    def waiting_for_keeper(self, owner: str, line_id: str) -> bool:
        return bool(
            self.db.execute(
                "SELECT 1 FROM pending WHERE owner=? AND actor=? AND line_id=?",
                (owner, ASSISTANT, line_id),
            ).fetchone()
        )

    def delivery_failed(self, failure: Failure):
        event = failure.event
        if event.kind not in (Ask.kind, Reply.kind):
            return
        message = event.decode(Ask if event.kind == Ask.kind else Reply)
        if self.waiting_for_keeper(message.owner, message.line_id):
            self.finish(message.owner, ASSISTANT, "这次没能确认守塔人的回信，请稍后再问。", "link")

    def relay(self, event: Envelope):
        actor = event.to
        agent = self.agendas[actor]
        if actor == KEEPER and event.sender == ASSISTANT and event.kind == Ask.kind:
            request = event.decode(Ask)
            if not self.waiting_for_keeper(request.owner, request.line_id):
                return
            agent.send(
                ASSISTANT,
                Reply(
                    owner=request.owner,
                    line_id=request.line_id,
                    text=self.request(request.owner, request.action),
                ),
                reply_to=event.id,
            )
        elif actor == ASSISTANT and event.sender == KEEPER and event.kind == Reply.kind:
            answer = event.decode(Reply)
            if not self.waiting_for_keeper(answer.owner, answer.line_id):
                return
            self.directory.remember(answer.owner, actor, "守塔人上次回信", answer.text)
            self.finish(answer.owner, actor, "守塔人回信了。" + answer.text, "link")

    def arrivals(self, arrival):
        for (uid,) in self.db.execute(
            "SELECT owner FROM watches WHERE after_day<?", (arrival.day,)
        ).fetchall():
            self.db.execute("DELETE FROM watches WHERE owner=?", (uid,))
            if self.directory.relation(uid, KEEPER).enabled:
                report = f"你等的{arrival.ship}到港了。第 {arrival.day} 夜，{arrival.pier}。"
                self.directory.remember(uid, KEEPER, "到港约定", report)
                self.directory.append(uid, KEEPER, report, "system")
                self.accounts.notify(uid)

    async def plan(self, actor: str, job: Job):
        chat = job.event.decode(ChatJob)

        result = await converse(self.app, actor, chat)

        def apply():
            if result.action == "explore" and actor in POSITIONS:
                try:
                    self.app.island.guides.invite(
                        chat.owner, actor, chat.source, now_ms(), record=False
                    )
                    reply = "让我看看手上的事，再想想可以带你去哪里。"
                except ValueError as error:
                    reply = str(error)
                self.finish(chat.owner, actor, reply, chat.source)
                return
            if result.action.startswith("help_") and actor in POSITIONS:
                site = result.action.removeprefix("help_")
                reply = self.app.island.parties.invite(chat.owner, actor, site)
                if not reply:
                    self.app.inhabitants.wake(actor, chat.line_id)
                    reply = self.directory.recall(chat.owner, actor)["共建约定"]
                self.finish(chat.owner, actor, reply, chat.source)
                return
            if result.action != "answer" and actor == ASSISTANT:
                self.agendas[actor].send(
                    KEEPER, Ask(owner=chat.owner, line_id=chat.line_id, action=result.action)
                )
                return
            reply = (
                result.reply
                if result.action == "answer"
                else self.request(chat.owner, result.action)
            )
            if result.note and not self.directory.notes.save(chat.owner, actor, result.note):
                reply = "长期记忆已满。这次的话只留在聊天记录里，可以在 Star Link 管理记忆。"
            self.finish(chat.owner, actor, reply, chat.source)

        return apply
