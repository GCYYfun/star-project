"""One Agent can receive a task on WS and operate the World over QUIC."""

import asyncio
from contextlib import AsyncExitStack, asynccontextmanager
from uuid import uuid4

from star_model import Model, Request
from star_world_protocol import Action, AgentClient, Packet, RejectAction

from .contracts import CHANGED, LIGHT, REPORT, REQUEST, Light, Report, State, Task


class Guide:
    def __init__(self, model: Model, world: str):
        self.model = model
        self.world = world
        self.pending: dict[str, asyncio.Future[tuple[str, State]]] = {}

    def changed(self, packet: Packet, state: State) -> None:
        refs = packet.content.get("refs", [])
        if packet.sender != self.world or len(refs) != 1:
            return
        future = self.pending.get(refs[0])
        if future and not future.done():
            future.set_result((packet.content["event_id"], state))

    async def request(self, action: Action, task: Task) -> Report:
        if action.sender == self.world:
            raise RejectAction("requester_required")
        await action.accepted("收到信标委托")
        await action.running({"text": "正在联系世界"})
        # Install the waiter before sending. Event and Outcome may arrive in either order.
        key = uuid4().hex
        future = self.pending[key] = asyncio.get_running_loop().create_future()
        try:
            async with asyncio.timeout(5):
                result = await LIGHT.invoke(
                    self.field,
                    self.world,
                    Light(level=task.level),
                    intent="点亮信标",
                    action_id=key,
                )
                event_id, observed = await future
        finally:
            self.pending.pop(key)
        if observed != result or result.level != task.level:
            raise ValueError("World event and action disagree")
        summary = f"信标已点亮，亮度 {result.level}，世界版本 {result.revision}。"
        text = await self.model.generate(Request.prompt(summary))
        report = Report(state=result, text=text, world_action=key, world_event=event_id)
        await REPORT.emit(self.front, action.sender, report, refs=[action.id, event_id])
        return report

    @asynccontextmanager
    async def serve(self, front: AgentClient, field: AgentClient | None = None):
        """Use one full-duplex peer by default. An optional second peer faces the World."""
        async with AsyncExitStack() as stack:
            tool = REQUEST.bind(self.request)
            changes = CHANGED.accepts(self.changed)
            if field is None:
                self.field = self.front = await stack.enter_async_context(
                    front.in_world(self.world, tools=[tool], events=[REPORT.emits(), changes])
                )
            else:
                self.field = await stack.enter_async_context(
                    field.in_world(self.world, events=[changes])
                )
                self.front = await stack.enter_async_context(
                    front.connect(tools=[tool], events=[REPORT.emits()])
                )
            await self.field.get_capability(self.world, "tool", LIGHT.name, LIGHT.revision)
            yield
