"""Control event order independently of network and renderer latency."""

from contextlib import closing
from types import SimpleNamespace

import pytest
from star_game import Walk, api, now_ms
from star_harbor.society import Society
from star_model import Echo, Model


@pytest.mark.parametrize("interrupt", ["none", "reroute", "reconnect", "replace"])
def test_arrival_is_bound_to_the_originating_trip(tmp_path, monkeypatch, interrupt):
    owner, resident = "traveler", "ferryman"
    session = "game.traveler.first"
    context = SimpleNamespace(sender=session)
    at = now_ms()
    monkeypatch.setattr("star_harbor.island.now_ms", lambda: at)
    monkeypatch.setattr("star_harbor.meetings.now_ms", lambda: at)

    # Capture the real scheduled and outgoing payloads. Release each exactly
    # where needed, with the same world clock and proximity in both branches.
    scheduled, outbound = [], []

    def schedule(key, lane, body, *, when):
        assert lane == "visits" and key == body.ticket and when == body.due / 1000
        scheduled.append(body)

    def send(target, body):
        outbound.append((target, body))

    with closing(Society(tmp_path, Model(Echo()), 0, 8)) as app, app.db:
        meetings = app.island.meetings
        app.accounts.presence(session, True)
        app.port.place.join(owner, "旅客")
        app.port.island.join(owner, "旅客", "human", at)
        monkeypatch.setattr(app.port.agenda, "schedule", schedule)
        monkeypatch.setattr(app.port.agenda, "send", send)
        trip = meetings.approach(context, api.Approach(resident=resident))
        (visitor,) = scheduled
        assert visitor.session == session and visitor.ticket == trip.ticket
        assert visitor.due == trip.route.end > at
        if interrupt == "reroute":
            app.island.walk(context, Walk(stop=True))
        at = visitor.due
        meetings.arrive(visitor)
        if interrupt == "reroute":
            assert not outbound
        else:
            assert outbound == [(resident, visitor)]
            assert app.port.island.together(owner, resident, at)
            if interrupt == "reconnect":
                app.accounts.presence(session, False)
                app.accounts.presence("game.traveler.second", True)
                assert meetings.read(owner, "game.traveler.second") is None
            if interrupt == "replace":
                replacement = meetings.approach(context, api.Approach(resident="keeper"))
            # Delivery can repeat, but a valid encounter introduces the parties only once.
            meetings.receive(*outbound[0])
            meetings.receive(*outbound[0])
        state = meetings.read(owner, session)
        if interrupt == "replace":
            assert state.ticket == replacement.ticket and state.status == "travelling"
        else:
            assert state.status == ("met" if interrupt == "none" else "missed")
        assert app.directory.relation(owner, resident).met is (interrupt == "none")
        assert len(app.directory.history(owner, resident)) == (1 if interrupt == "none" else 0)
