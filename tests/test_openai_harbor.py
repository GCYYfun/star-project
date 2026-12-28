from unittest.mock import AsyncMock

import pytest
from aiohttp import ClientSession
from star_harbor.service import select_model
from star_link import Text
from star_model import Choice, Model, ModelError, OpenAIDecisions, OpenAIResponses
from star_world_protocol import Envelope

from examples.mailbox.characters import (
    ASSISTANT,
    KEEPER,
    LINK,
    AssistantMemory,
    KeeperMemory,
    assistant,
    keeper,
)


async def test_select_explicit_env_source_without_inheriting_other_settings(tmp_path, monkeypatch):
    config = tmp_path / "example.env"
    config.write_text("OPENAI_API_KEY=test-value\nOPENAI_MODEL_BASE_URL=https://example.invalid\n")
    monkeypatch.setenv("OPENAI_API_KEY", "other-value")
    monkeypatch.setenv("STAR_CHAT_ENDPOINT", "https://example.invalid")
    monkeypatch.delenv("STAR_GATEWAY_TOKEN", raising=False)
    async with ClientSession() as session:
        model, token = select_model(session, openai_env=config)
        assert isinstance(model.provider, OpenAIResponses)
        assert model.provider.default_model == "gpt-6.2-sol"
        assert isinstance(model.decisions, OpenAIDecisions)
        assert model.decisions.model == "gpt-6-luna"
        assert token not in ("test-value", "demo-model")
        assert "test-value" not in repr(model)
        config.write_text("OTHER=unrelated\n")
        with pytest.raises(ValueError, match="OPENAI_API_KEY"):
            select_model(session, openai_env=config)


async def test_decision_failure_does_not_trigger_offline_keyword_action():
    provider = AsyncMock()
    decisions = AsyncMock()
    decisions.decide.side_effect = ModelError("upstream_http_429")
    model = Model(provider, decisions)
    memory = KeeperMemory(enabled=True)
    [effect] = await keeper(memory, Envelope.create(LINK, KEEPER, Text(text="到港提醒我")), model)
    assert "未执行" in effect.body.text
    assert effect.to == LINK and memory.waiting_for is None
    provider.stream.assert_not_called()


async def test_model_routing_with_no_keyword_forwards_only_intent():
    provider = AsyncMock()
    decisions = AsyncMock()
    decisions.decide.return_value = Choice(value="locate", confidence=0.99)
    model = Model(provider, decisions)
    [effect] = await assistant(
        AssistantMemory(),
        Envelope.create(LINK, ASSISTANT, Text(text="打听一下星渡号的近况")),
        model,
    )
    assert effect.to == KEEPER and effect.body.model_dump() == {"action": "locate"}
    provider.stream.assert_not_called()


async def test_watch_intent_cannot_grant_permission():
    decisions = AsyncMock()
    decisions.decide.return_value = Choice(value="watch", confidence=1.0)
    memory = KeeperMemory()
    [effect] = await keeper(
        memory,
        Envelope.create(LINK, KEEPER, Text(text="到港提醒我")),
        Model(AsyncMock(), decisions),
    )
    assert not memory.enabled and memory.waiting_for is None
    assert "先" in effect.body.text


async def test_dialogue_is_bounded_and_contacts_have_separate_context():
    class TestText:
        async def stream(self, request):
            yield "收到"

    decisions = AsyncMock()
    decisions.decide.return_value = Choice(value="answer", confidence=0.99)
    model = Model(TestText(), decisions)
    memory = AssistantMemory()
    for i in range(5):
        [effect] = await assistant(
            memory, Envelope.create(LINK, ASSISTANT, Text(text=f"翻译码头 {i}")), model
        )
        assert effect.body.text == "收到"
    assert len(memory.turns) == 6 and memory.turns[0].content == "翻译码头 2"
    assert KeeperMemory().turns == []
