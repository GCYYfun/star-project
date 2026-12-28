"""Authorization order, consumer isolation and message identity, without network timing."""

import sqlite3
from contextlib import closing

import pytest
from star_world_protocol import RejectAction


class Island:
    def __init__(self, db):
        from star_link import direct

        self.now = 1_800_000_000_000
        self.human = direct.User("visitor", "云杉", False, "game-1", "phone")
        self.other = direct.User("visitor", "云杉", False, "link-2", "tablet")
        self.agent = direct.User("ac-1", "云杉", True, "peer-1", "ac-1")
        self.stranger = direct.User("ac-2", "云杉", True, "peer-2", "ac-2")
        self.meetings = {"encounter": (self.human, self.agent)}
        self.api = direct.api
        self.box = direct.Inbox(db, self.meetings.get, clock=lambda: self.now)
        self.thread = self.box.open(self.human, direct.api.Open(encounter_id="encounter"))

    def ref(self):
        return dict(thread_id=self.thread.thread_id, revision=self.thread.revision)

    def decide(self, who, decision):
        self.thread = self.box.decide(who, self.api.Decide(**self.ref(), decision=decision))

    def link(self):
        self.decide(self.human, "request")
        self.decide(self.agent, "accept")

    def send(self, who, key, text="沿岸见", reply=None):
        return self.box.append(
            who, self.api.Append(**self.ref(), send_id=key, text=text, reply_to=reply)
        )

    def history(self, who):
        return self.box.history(who, self.api.History(**self.ref())).items


@pytest.fixture
def island():
    with closing(sqlite3.connect(":memory:")) as db:
        yield Island(db)


def test_contact_consent_and_reply_grants(island):
    s = island
    assert s.box.open(s.agent, s.api.Open(encounter_id="encounter")) == s.thread
    with pytest.raises(RejectAction):
        s.send(s.other, "elsewhere")
    with pytest.raises(RejectAction):
        s.send(s.stranger, "impersonate")
    s.decide(s.agent, "request")
    with pytest.raises(RejectAction):
        s.decide(s.agent, "accept")
    s.decide(s.human, "decline")
    s.decide(s.human, "request")
    s.decide(s.human, "cancel")
    s.link()
    s.meetings.clear()
    ask = s.send(s.other, "a")
    with pytest.raises(RejectAction):
        s.send(s.agent, "unsolicited")
    with pytest.raises(RejectAction):
        s.send(s.agent, "wrong", reply="unknown")
    answer = s.send(s.agent, "b", reply=ask.message_id)
    assert answer.position == 2
    with pytest.raises(RejectAction):
        s.send(s.agent, "duplicate", reply=ask.message_id)
    previous = s.ref()
    grant = s.api.Grant(**previous, scope="proactive", enabled=True)
    with pytest.raises(RejectAction):
        s.box.grant(s.agent, grant)
    s.thread = s.box.grant(s.other, grant)
    with pytest.raises(RejectAction):
        s.box.append(s.agent, s.api.Append(**previous, text="旧授权", send_id="stale"))
    assert s.send(s.agent, "hello").position == 3
    s.thread = s.box.grant(s.human, s.api.Grant(**s.ref(), scope="proactive", enabled=False))
    delayed = s.send(s.human, "c")
    s.now += 8 * 86400_000
    with pytest.raises(RejectAction):
        s.send(s.agent, "too-late", reply=delayed.message_id)
    assert len(s.history(s.other)) == 4


def test_idempotence_and_archive_boundaries(island):
    s = island
    first = s.send(s.human, "same")
    assert s.send(s.human, "same") == first
    with pytest.raises(RejectAction, match="send_conflict"):
        s.send(s.human, "same", "不同的内容")
    s.link()
    key = s.thread.thread_id
    query = s.api.Lookup(thread_id=key, send_id="same")
    assert s.box.lookup(s.other, query).receipt == first
    assert s.box.lookup(s.agent, query).receipt is None
    assert s.send(s.agent, "same", reply=first.message_id).position == 2
    s.decide(s.human, "remove")
    assert len(s.history(s.human)) == 2
    with pytest.raises(RejectAction):
        s.history(s.agent)
    with pytest.raises(RejectAction):
        s.send(s.other, "removed")
    with pytest.raises(RejectAction):
        s.box.open(s.agent, s.api.Open(encounter_id="encounter"))
    s.meetings["second"] = (s.agent, s.human)
    s.thread = s.box.open(s.agent, s.api.Open(encounter_id="second"))
    assert s.thread.thread_id == key and not s.history(s.agent)
    assert s.box.lookup(s.agent, query).receipt is None
    with pytest.raises(RejectAction):
        s.send(s.agent, "late", reply=first.message_id)
    s.link()
    assert s.send(s.human, "new").position == 3
    assert [m.position for m in s.history(s.agent)] == [3]
    s.decide(s.agent, "block")
    assert s.box.blocked(s.human.key, s.agent.key)
    with pytest.raises(RejectAction):
        s.decide(s.human, "unblock")
    s.decide(s.agent, "unblock")
    assert not s.box.blocked(s.agent.key, s.human.key)
    with pytest.raises(RejectAction):
        s.send(s.agent, "unblocked")
    assert len(s.history(s.human)) == 3


def test_old_feed_and_new_meeting_cannot_restore_revoked_access(island):
    s = island
    s.link()
    s.send(s.human, "first")
    page = s.box.sync(s.agent, s.api.Sync()).model_dump()
    assert page["changes"][-1]["position"] == 1
    s.box.authorize_read(s.agent, "inbox.sync", {}, page)
    # A later encounter while linked does not create a reserve permission.
    s.meetings["second"] = (s.human, s.agent)
    proof = s.api.Open(encounter_id="second")
    assert s.box.open(s.human, proof) == s.thread
    s.decide(s.human, "remove")
    with pytest.raises(RejectAction, match="spent_encounter"):
        s.box.open(s.agent, proof)
    s.meetings["third"] = (s.human, s.agent)
    s.thread = s.box.open(s.human, s.api.Open(encounter_id="third"))
    s.link()
    with pytest.raises(RejectAction, match="access_denied"):
        s.box.authorize_read(s.agent, "inbox.sync", {}, page)
    assert all(c.position is None for c in s.box.sync(s.agent, s.api.Sync()).changes)


def test_sync_progress_is_scoped_and_durable(tmp_path):
    from star_link import direct

    path = tmp_path / "link.db"
    with closing(sqlite3.connect(path)) as db:
        s = Island(db)
        s.link()
        for i in range(6):
            assert s.send(s.other, f"send-{i}").position == i + 1
        last = s.box.history(s.agent, s.api.History(**s.ref(), limit=2))
        page = s.box.history(s.agent, s.api.History(**s.ref(), limit=2, before=last.before))
        assert [m.position for m in [*page.items, *last.items]] == [3, 4, 5, 6]
        window = s.box.sync(s.agent, s.api.Sync(limit=2))
        assert window.more and window.changes
        later = s.box.sync(s.agent, s.api.Sync(cursor=window.next_cursor, limit=2))
        with pytest.raises(RejectAction):
            s.box.ack(s.agent, s.api.Ack(cursor=later.next_cursor))
        for wrong in (s.stranger, s.human, s.other):
            with pytest.raises(RejectAction):
                s.box.sync(wrong, s.api.Sync(cursor=window.next_cursor))
        device = s.box.sync(s.human, s.api.Sync())
        with pytest.raises(RejectAction):
            s.box.ack(s.other, s.api.Ack(cursor=device.next_cursor))
        s.box.ack(s.agent, s.api.Ack(cursor=window.next_cursor))
        db.commit()
    with closing(sqlite3.connect(path)) as db:
        box = direct.Inbox(db, lambda _: None, clock=lambda: s.now)
        assert box.sync(s.agent, s.api.Sync(limit=2)) == later
        box.ack(s.agent, s.api.Ack(cursor=later.next_cursor))
        box.ack(s.agent, s.api.Ack(cursor=later.next_cursor))
        rest = box.sync(s.agent, s.api.Sync())
        assert rest.changes and not rest.more
        assert rest.changes[-1].position == 6
        assert all("text" not in change.model_dump() for change in rest.changes)
