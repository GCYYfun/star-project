"""One bounded model read over each binding, followed by the real two-hop harbor case."""

import asyncio

import pytest
from aiohttp import ClientSession, CookieJar
from star_agent import Query, ReadTools
from star_model import Call, Choice, Chunk, Echo, Model, ModelError, Request, ToolResult
from star_world_protocol import Tool

from examples.station import INSPECT, network
from tests.harbor_session import join, running, send


class Research:
    def __init__(self, calls):
        self.calls = calls
        self.seen = []

    async def stream(self, request):
        self.seen.append(request)
        if request.tool_choice != "none":
            yield Chunk(calls=self.calls)
        else:
            evidence = request.messages[-1]
            assert isinstance(evidence, ToolResult)
            yield "确认了。" + evidence.content


def request_station(key):
    return Call(id=key, name="level", arguments={"point": "bay"})


def grant(**kwargs):
    return ReadTools(
        "visitor", [Query("level", "station", INSPECT, lambda x: f"{x.level} m")], **kwargs
    )


@pytest.mark.parametrize("mode", ["ws", "quic", "pb1"])
async def test_response_reads_station_via_swp_and_only_projects_the_level(mode, tmp_path):
    visits = []

    async def report(ctx, params):
        visits.append((ctx.id, params))
        return {"point": "sensitive", "level": 72}

    reaction = Research((request_station("model_1"),))
    async with (
        asyncio.timeout(10),
        network(mode, tmp_path) as connect,
        connect("station", tools=[Tool(INSPECT.spec(), report)]),
        connect("visitor") as client,
    ):
        tools = grant()
        result = await tools.answer(
            Model(reaction), client, Request.prompt("height?"), required=True
        )
        assert result == "确认了。72 m"
        assert visits[0][0] != "model_1" and visits[0][1] == {"point": "bay"}
        assert len(reaction.seen) == 2
        assert "sensitive" not in str(reaction.seen)
        assert reaction.seen[-1].messages[-1].call_id == "model_1"


@pytest.mark.parametrize(
    "condition", ["scope", "ambiguous", "contract", "limit", "argument", "projection"]
)
async def test_query_boundaries(condition, tmp_path):
    received = []

    def read(ctx, body):
        received.append(body)
        return {"point": "bay", "level": 20}

    spec = INSPECT.spec()
    if condition == "contract":
        spec["output_schema"] = {"type": "object"}
    group = (request_station("model_1"),)
    if condition == "limit":
        group = (*group, request_station("model_2"))
    if condition == "argument":
        group = (Call(id="fake", name="level", arguments={"point": "bay", "peer": "other"}),)
    if condition == "scope":
        group = (Call(id="fake", name="change_level", arguments={"point": "bay"}),)
    if condition == "ambiguous":
        group = (*group, *group)
    reaction = Research(group)
    async with (
        asyncio.timeout(10),
        network("ws", tmp_path) as connect,
        connect("station", tools=[Tool(spec, read)]),
        connect("visitor") as client,
    ):
        tools = grant(max_calls=1, max_bytes=1 if condition == "projection" else 500)
        with pytest.raises(ModelError):
            await tools.answer(Model(reaction), client, Request.prompt("test"))
        assert len(received) == int(condition == "projection")
        assert len(reaction.seen) == 1


class AskForProgress:
    async def decide(self, request):
        value = "survey" if "survey" in request.choices else next(iter(request.choices))
        return Choice(value=value, confidence=0.99)


@pytest.mark.parametrize("paid_path", [False, True])
async def test_assistant_asks_keeper_for_public_facts_and_cannot_start_work(tmp_path, paid_path):
    language = Research((Call(id="query", name="island_status", arguments={"topic": "bridge"}),))
    model = Model(language, AskForProgress()) if paid_path else Model(Echo())
    async with (
        asyncio.timeout(20),
        running(tmp_path, model) as (app, url),
        ClientSession(cookie_jar=CookieJar(unsafe=True)) as http,
        await join(url, http, "link") as phone,
    ):
        await send(phone, "resident.survey", {"topic": "bridge"}, "keeper", denied=True)
        await send(phone, "link.say", {"text": "请查查北湾栈桥还需要什么物资？"}, "assistant")
        while (state := await send(phone, "link.profile", {}, "inbox"))["pending"]:
            await phone.next_event()
        text = state["lines"][-1]["text"]
        assert "北湾栈桥还没开工" in text and "4 份木材" in text
        assert not app.port.island.project("bridge").planned
        if paid_path:
            assert len(language.seen) == 2
            evidence = language.seen[1].messages[-1].content
            assert "海岸小屋" not in evidence and state["id"] not in evidence
            assert "北湾栈桥" in evidence
