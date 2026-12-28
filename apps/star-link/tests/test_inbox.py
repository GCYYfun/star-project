from unittest.mock import AsyncMock

from star_link import Inbox, Text
from star_world_protocol import Envelope


async def test_inbox_persists_before_ack_and_filters_owner(tmp_path):
    path = tmp_path / "inbox.db"
    peer = AsyncMock()
    peer.identity = "alice"
    event = Envelope.create("ac", "alice", Text(text="hello"))
    event2 = Envelope.create("ac", "alice", Text(text="next"))
    peer.receive.side_effect = [event, event, event2]
    with Inbox(path) as inbox:
        assert await inbox.receive(peer) == event
    with Inbox(path) as inbox:
        assert await inbox.receive(peer) == event2
        assert inbox.history("alice", "ac") == [event, event2]
        assert inbox.history("bob", "ac") == []
        assert peer.ack.await_count == 3
