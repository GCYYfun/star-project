"""Private memory management and prompts survive moving between the two clients."""

import asyncio
from contextlib import closing

import pytest
from star_harbor.conversation import pin_request
from star_harbor.society import Society
from star_link import Contacts, Say
from star_model import Echo, Model
from star_world_protocol import ActionError

from .test_residents import browser, invoke, live, session, until


def test_import_existing_single_note_once(tmp_path):
    with closing(Society(tmp_path, Model(Echo()), 0, 12)) as app, app.db:
        app.directory.remember("user", "keeper", "玩家请你记住的话", "旧寄语")
    for _ in range(2):
        with closing(Society(tmp_path, Model(Echo()), 0, 12)) as app:
            (note,) = app.directory.notes.read("user", "keeper").entries
            assert note.text == "旧寄语"
            assert "玩家请你记住的话" not in app.directory.recall("user", "keeper")


@pytest.mark.parametrize(
    "text",
    [
        "不要记住灯塔",
        "记住了吗？",
        "请把记住翻成英文",
        "我喜欢海风",
        "我叫风铃",
        "记住了。",
        "记住！",
        "记住怎么翻译成英文",
        "记住了没有",
        "记住了没",
        "记住用英语怎么说",
        "记住这个词怎么翻译",
    ],
)
def test_no_implicit_notes(text):
    assert not pin_request(text)


@pytest.mark.parametrize(
    "text",
    [
        "请记住，暗号是帆影。",
        "帮我记一下今天下雨了",
        "替我记下我喜欢翻译",
        "记住今天没有下雨",
        "请记住我特别喜欢做笔记",
    ],
)
def test_explicit_notes_still_have_content(text):
    assert pin_request(text)


@pytest.mark.parametrize(
    "text",
    [
        "请记住样本甲，不许记住样本乙。",
        "请记住样本甲，别把样本乙记下来。",
        "请记住样本甲，不要将样本乙存入长期记忆。",
        "请记住样本甲，但不要再记住样本乙。",
        "请记住样本甲，别再把样本乙记下来。",
    ],
    ids=["direct", "object-before-verb", "no-storage", "no-more", "no-more-before-object"],
)
async def test_declining_to_remember_cannot_save_the_conversation(tmp_path, text):
    async with (
        asyncio.timeout(10),
        browser() as owner,
        live(tmp_path, Model(Echo()), interval=80) as url,
        await session(owner, url, "link") as link,
    ):
        book = Contacts(link)
        await book.say("keeper", text)
        await until(owner, url, lambda p: not p["pending"])
        answer = (await book.history("keeper")).lines[-1]
        assert len((await book.notes("keeper")).entries) == 0
        assert not answer.mine and "不会加入长期记忆" in answer.text


async def test_authenticated_inbox_and_context_after_forgetting(tmp_path):
    class Recording:
        def __init__(self):
            self.inputs = []

        async def stream(self, request):
            self.inputs.append(" ".join(message.content for message in request.messages))
            yield "我记住了。"

    model = Recording()
    async with (
        asyncio.timeout(12),
        browser() as first,
        browser() as second,
        live(tmp_path, Model(model), interval=80) as url,
        await session(first, url, "link") as link,
        await session(second, url, "link") as stranger,
    ):
        mine = Contacts(link)
        other = Contacts(stranger)
        await invoke(link, "keeper", Say(text="请记住我的暗号是月光贝。"))
        await until(first, url, lambda p: not p["pending"])
        await mine.remember("keeper", "我爱吃杏子。")
        notes = await mine.notes("keeper")
        assert len(notes.entries) == 2
        assert not (await mine.notes("assistant")).entries
        assert not (await other.notes("keeper")).entries
        secret = notes.entries[-1]
        with pytest.raises(ActionError):
            await other.forget("keeper", secret.id)
        await mine.say("keeper", "我说过什么？")
        await until(first, url, lambda p: not p["pending"])
        assert "月光贝" in model.inputs[-1]
        for _ in range(2):
            await mine.forget("keeper", secret.id, action_id="erase")
        await mine.say("keeper", "我喜欢什么呢")
        await until(first, url, lambda p: not p["pending"])
        assert "月光贝" not in model.inputs[-1] and "杏子" in model.inputs[-1]
        assert any("月光贝" in item.text for item in (await mine.history("keeper")).lines)


async def test_forget_waits_for_reply_then_excludes_echo_from_future_context(tmp_path):
    started = asyncio.Event()
    release = asyncio.Event()
    marker = "测试样本甲"
    recalled = []

    class Delayed:
        async def stream(self, request):
            recalled.append(any(marker in m.content for m in request.messages))
            if len(recalled) == 1:
                started.set()
                await release.wait()
                yield f"上一条是{marker}"
            else:
                yield "收到"

    async with (
        asyncio.timeout(12),
        browser() as owner,
        live(tmp_path, Model(Delayed()), interval=80) as url,
        await session(owner, url, "link") as link,
    ):
        mine = Contacts(link)
        await mine.remember("keeper", marker)
        (note,) = (await mine.notes("keeper")).entries
        await mine.say("keeper", "之前记录了什么？")
        await started.wait()
        try:
            with pytest.raises(ActionError, match="正在回信"):
                await mine.forget("keeper", note.id)
            assert len((await mine.notes("keeper")).entries) == 1
        finally:
            release.set()
        await until(owner, url, lambda p: not p["pending"])
        await mine.forget("keeper", note.id)
        await mine.say("keeper", "继续聊天吧")
        await until(owner, url, lambda p: not p["pending"])
        assert recalled == [True, False]
        assert not (await mine.notes("keeper")).entries
        assert any(marker in line.text for line in (await mine.history("keeper")).lines)


async def test_failed_reply_does_not_store_a_note_or_expose_provider_details(tmp_path):
    class Broken:
        async def stream(self, request):
            yield "尚未完成的回答"
            raise RuntimeError("internal-test-detail")

    async with (
        asyncio.timeout(10),
        browser() as owner,
        live(tmp_path, Model(Broken()), interval=80) as url,
        await session(owner, url, "link") as link,
    ):
        book = Contacts(link)
        await book.say("keeper", "请记住测试样本丙。")
        await until(owner, url, lambda p: not p["pending"])
        answer = (await book.history("keeper")).lines[-1]
        assert not answer.mine and "未执行操作" in answer.text
        assert "internal-test-detail" not in answer.text and "尚未完成" not in answer.text
        assert not (await book.notes("keeper")).entries
