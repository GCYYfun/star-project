import asyncio

from star_agent import SQLiteJournal
from star_agent.mailbox import Agent
from star_game import Arrival, Watch
from star_harbor.demo import scenario
from star_link import Permission, QueryStatus, Status, Text
from star_model import Echo, Model
from star_world_protocol import Envelope
from star_world_protocol.mailbox import connect

from examples.mailbox.characters import (
    ASSISTANT,
    KEEPER,
    LINK,
    PLAYER,
    WORLD,
    AssistantMemory,
    KeeperMemory,
    assistant,
    keeper,
)
from examples.mailbox.network import network, token


async def test_real_socket_restart_offline_reminder_and_followup(tmp_path):
    async with asyncio.timeout(5):
        trace = await scenario(tmp_path)
    assert "东三号码头" in trace[-1]
    assert sum("到港了" in line for line in trace) == 1


async def test_revoke_cancels_pending_and_player_cannot_consent():
    model = Model(Echo())
    state = KeeperMemory()
    await keeper(state, Envelope.create(PLAYER, KEEPER, Permission(enabled=True)), model)
    assert not state.enabled
    await keeper(state, Envelope.create(LINK, KEEPER, Permission(enabled=True)), model)
    await keeper(state, Envelope.create(PLAYER, KEEPER, Watch(ship="A")), model)
    assert state.waiting_for == "A"
    await keeper(state, Envelope.create(LINK, KEEPER, Permission(enabled=False)), model)
    assert not state.enabled and state.waiting_for is None
    arrival = Arrival(ship="A", pier="B", day=1)
    assert not await keeper(state, Envelope.create(WORLD, KEEPER, arrival), model)


async def test_assistant_only_passes_an_intent_and_can_cancel():
    model = Model(Echo())
    state = KeeperMemory(enabled=True, waiting_for="A")
    private = "不用提醒我了，我今天想休息"
    [message] = await assistant(
        AssistantMemory(), Envelope.create(LINK, ASSISTANT, Text(text=private)), model
    )
    assert message.to == KEEPER
    assert message.body.model_dump() == {"action": "cancel"}
    await keeper(state, Envelope.create(ASSISTANT, KEEPER, message.body), model)
    assert not state.waiting_for and state.enabled


async def test_personal_agent_asks_ac_for_public_info(tmp_path):
    model = Model(Echo())
    async with asyncio.timeout(5), network(tmp_path) as url:
        async with (
            connect(url, token(LINK)) as user,
            connect(url, token(KEEPER)) as ac,
            connect(url, token(ASSISTANT)) as bot,
        ):
            with (
                Agent(ASSISTANT, AssistantMemory(), assistant, model) as personal,
                Agent(KEEPER, KeeperMemory(), keeper, model) as guard,
            ):
                await user.emit(ASSISTANT, Text(text="问问守塔人渡船在哪"))
                await personal.step(bot)
                await guard.step(ac)
                await personal.step(bot)
                reply = await user.receive()
                assert reply.sender == ASSISTANT
                assert "守塔人回信" in reply.decode(Text).text
                await user.ack(reply)


async def test_crash_after_sending_but_before_ack(tmp_path):
    model = Model(Echo())
    path = tmp_path / "keeper.sqlite"
    async with asyncio.timeout(5), network(tmp_path) as url, connect(url, token(LINK)) as user:
        async with connect(url, token(KEEPER)) as ac:
            with Agent(KEEPER, KeeperMemory(), keeper, model, journal=SQLiteJournal(path)) as first:
                await user.emit(KEEPER, Permission(enabled=True))
                event = await ac.receive()
                [result] = await first.decide(event)
                await ac.send(result)
                # The original input remains unacknowledged when this session disappears.
                assert await user.receive() == result
                await user.ack(result)
        async with connect(url, token(KEEPER)) as ac:
            with Agent(
                KEEPER, KeeperMemory(), keeper, model, journal=SQLiteJournal(path)
            ) as restored:
                await restored.step(ac)
                query = await user.emit(KEEPER, QueryStatus())
                await restored.step(ac)
                reply = await user.receive()
                assert reply.reply_to == query.id
                assert reply.decode(Status).enabled
                await user.ack(reply)
