"""Control distance, time and bodies directly at the World boundary."""

import sqlite3
from contextlib import closing
from dataclasses import replace
from types import SimpleNamespace

import pytest
from star_game import Island, Point, Walk, World
from star_world_protocol import RejectAction


def test_original_world_resolver_still_serves_scene_only():
    legacy = SimpleNamespace(subject_id="ac-old", name="青峰", epoch=1)
    with closing(sqlite3.connect(":memory:")) as db:
        node = World(db, lambda binding, peer, scope: legacy)
        node._join("ws", "peer", legacy, legacy.name)
        body = node.visitors()["peer"]
        assert body.modules == {"scene"} and not body.private and not body.walk
        assert node._sense(legacy.subject_id).self_id == body.actor_id


class Shore:
    def __init__(self, db):
        from star_game import encounters

        self.now = 1000
        self.api = encounters.api
        self.island = Island(db)
        self.bodies = {}
        self.blocklist = set()
        for peer, x in (("a", 0), ("b", 2), ("c", -3), ("d", 12)):
            self.island.join(
                peer, "云杉", "human" if peer == "b" else "agent", self.now, spawn=Point(x=x, z=9)
            )
            self.bodies[peer] = encounters.Body(
                subject=peer,
                actor_id="actor-" + peer,
                peer=peer,
                modules=frozenset({"scene", "speech", "direct"}),
                walk=True,
            )
        self.room = encounters.Room(
            self.island,
            lambda: self.bodies.copy(),
            lambda a, b: (a, b) in self.blocklist,
            clock=lambda: self.now,
        )

    def invite(self):
        return self.room.open("a", self.api.Open(mode="pair", actor_id="actor-b"))

    def accept(self, invitation, yes=True):
        return self.room.decide(
            "b",
            self.api.Decide(
                conversation_id=invitation.conversation_id, revision=invitation.revision, accept=yes
            ),
        )


@pytest.fixture
def shore():
    with closing(sqlite3.connect(":memory:")) as db:
        yield Shore(db)


def test_audience_only_shrinks(shore):
    s = shore
    channel = s.room.open("a", s.api.Open(mode="nearby"))
    speech = s.api.Say(
        conversation_id=channel.conversation_id, revision=channel.revision, text="听见潮声了吗？"
    )
    first = s.room.say("a", speech)
    assert set(first.audience) == {"a", "b", "c"}
    assert s.room.can_hear(first, "b")
    s.room.filter("b", s.api.Filter(actor_id="actor-a", policy="mute"))
    assert not s.room.can_hear(first, "b")
    s.blocklist.add(("a", "c"))
    assert not s.room.can_hear(first, "c")
    s.island.walk("d", Walk(x=3, z=9), s.now)
    s.now += 4000
    assert not s.room.can_hear(first, "d")
    s.room.filter("b", s.api.Filter(actor_id="actor-a", policy="default"))
    second = s.room.say("a", speech)
    assert set(second.audience) == {"a", "b", "d"}
    assert second.heard.position > first.heard.position
    s.bodies["b"] = replace(s.bodies["b"], actor_id="actor-new")
    assert not s.room.can_hear(second, "b")
    s.now = second.heard.expires_at
    assert not s.room.can_hear(second, "a")
    with pytest.raises(RejectAction):
        s.room.say("b", speech)


def test_arrival_invitation_and_expiry(shore):
    s = shore
    trip = s.room.approach("a", s.api.Approach(actor_id="actor-d"))
    assert s.room.read("a").visit.state == "travelling"
    s.island.walk("a", Walk(stop=True), s.now + 10)
    s.now = trip.route.end + 1
    assert s.room.read("a").visit.state == "cancelled"
    with pytest.raises(RejectAction):
        s.room.open("a", s.api.Open(mode="pair", actor_id="actor-d"))
    s.room.filter("b", s.api.Filter(actor_id="actor-a", policy="decline"))
    with pytest.raises(RejectAction):
        s.invite()
    s.room.filter("b", s.api.Filter(actor_id="actor-a", policy="default"))
    assert s.accept(s.invite(), False).state == "declined"
    stale = s.invite()
    s.now = stale.expires_at + 1
    with pytest.raises(RejectAction):
        s.accept(stale)
    pair = s.accept(s.invite())
    assert s.room.encounter(pair.encounter_id) == ("a", "b")
    s.bodies["b"] = replace(s.bodies["b"], actor_id="actor-new")
    assert not s.room.encounter(pair.encounter_id)
    s.room.collect()
    assert not s.room.encounter(pair.encounter_id)


def test_closed_channel_cannot_deliver_in_flight(shore):
    s = shore
    channel = s.room.open("a", s.api.Open(mode="nearby"))
    ref = dict(conversation_id=channel.conversation_id, revision=channel.revision)
    in_flight = s.room.say("a", s.api.Say(**ref, text="还在吗？"))
    s.room.leave("a", s.api.Leave(**ref))
    s.room.open("a", s.api.Open(mode="nearby"))
    assert not s.room.can_hear(in_flight, "b")


def test_missed_arrival_cannot_turn_into_a_meeting(shore):
    s = shore
    trip = s.room.approach("a", s.api.Approach(actor_id="actor-d"))
    away = s.island.walk("d", Walk(x=1, z=9), s.now)
    s.now = max(trip.route.end, away.end) + 1
    missed = s.room.read("a").visit
    assert missed.state == "missed"
    close = s.island.walk("d", Walk(x=12, z=9), s.now)
    s.now = close.end + 1
    assert s.island.together("a", "d", s.now)
    assert s.room.read("a").visit == missed


def test_an_invitation_targets_a_speech_capable_window(shore):
    s = shore
    # Window order must not change the actions advertised for the shared body.
    quiet = replace(s.bodies["b"], peer="view", modules=frozenset({"scene"}))
    s.bodies = {"view": quiet, **s.bodies}
    room = s.invite()
    assert s.accept(room).state == "active"
    s.bodies["view"] = s.bodies.pop("view")
    target = next(a for a in s.room.read("a").actors if a.actor_id == "actor-b")
    assert "invite" in target.actions


def test_a_temporary_meeting_cannot_revive_after_leaving_range(shore):
    s = shore
    proof = s.accept(s.invite()).encounter_id
    s.now = s.island.walk("b", Walk(x=12, z=9), s.now).end
    assert not s.room.encounter(proof)
    s.now = s.island.walk("b", Walk(x=2, z=9), s.now).end
    assert not s.room.encounter(proof)
