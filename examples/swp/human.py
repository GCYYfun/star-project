"""The Human's only application dependency is the SWP SDK and the shared contracts."""

import asyncio

from star_world_protocol import ActionError, HumanClient, Interaction

from .contracts import LIGHT, READ, REPORT, REQUEST, Light, Read, State, Task


async def inspect(peer: Interaction, world: str) -> State:
    return await READ.invoke(peer, world, Read(), intent="查看信标")


async def exercise(
    client: HumanClient, *, agent: str, world: str, task_id: str, level: int, replay: bool
) -> dict:
    async with client.in_world(world, events=[REPORT.accepts()]) as peer:
        catalog = await peer.list_capabilities(agent)
        if REQUEST.spec() not in catalog["tools"]:
            raise RuntimeError("Guide contract unavailable")

        before = await inspect(peer, world)
        try:
            await LIGHT.invoke(peer, world, Light(level=level), intent="直接操作信标")
        except ActionError as exc:
            if exc.status != "rejected" or str(exc) != "operator_required":
                raise
        else:
            raise RuntimeError("World accepted an unauthorized write")
        if await inspect(peer, world) != before:
            raise RuntimeError("Denied write changed the world")

        call = await REQUEST.start(
            peer, agent, Task(level=level), intent="请帮我点亮信标", action_id=task_id
        )
        steps = [item async for item in call]
        terminal = await call.result()
        report = REQUEST.decode(terminal)
        progress = [(item["sequence"], item["status"]) for item in steps]
        if progress != [(0, "accepted"), (1, "running"), (2, "completed")] or any(
            step["refs"] != [task_id] for step in steps
        ):
            raise RuntimeError("Broken outcome sequence")

        # An action replay returns its original receipt. Events are independent deliveries.
        if not replay:
            async with asyncio.timeout(5):
                packet = await peer.next_event()
            if (
                packet.sender != agent
                or packet.content["refs"] != [task_id, report.world_event]
                or REPORT.decode(packet) != report
            ):
                raise RuntimeError("Wrong report or correlation")

        after = await inspect(peer, world)
        if (
            after != report.state
            or after.level != level
            or after.revision != before.revision + (0 if replay else 1)
        ):
            raise RuntimeError("World readback disagrees with report")
        return {
            "task": task_id,
            "outcome": terminal["outcome_id"],
            "progress": [step["status"] for step in steps],
            "before": before.model_dump(),
            "report": report.model_dump(),
        }
