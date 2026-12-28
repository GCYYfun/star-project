"""A library archivist asks before changing a reader's holds. No game code."""

import sqlite3
from contextlib import closing

import pytest
from star_agent import Approvals, ApprovalUnavailable, Invocation

ACTOR = "archivist"
READER = "reader"


def hold():
    return Invocation(peer="library", name="reserve", params={"books": [{"id": 9}]})


def test_approval_freezes_input_across_restart_and_consumes_once(tmp_path):
    path = tmp_path / "holds.db"
    with closing(sqlite3.connect(path)) as db, db:
        reviews = Approvals(db)
        call = hold()
        offer = reviews.propose(ACTOR, READER, call, lifetime=100)
        call.params["books"][0]["id"] = 1
        offer.call.params.clear()
        for actor, reviewer in ((ACTOR, "visitor"), ("other", READER)):
            with pytest.raises(ApprovalUnavailable):
                reviews.decide(offer.id, actor=actor, reviewer=reviewer, accept=True)
        assert not reviews.active(reviewer="visitor")
        with pytest.raises(ApprovalUnavailable):
            reviews.execute(offer.id, actor=ACTOR, apply=lambda _: pytest.fail("unapproved"))
        with pytest.raises(ValueError):
            reviews.decide(offer.id, actor=ACTOR, reviewer=READER, accept="yes")
        result = reviews.decide(offer.id, actor=ACTOR, reviewer=READER, accept=True)
        assert result.status == "approved" and result.call == hold()

    with closing(sqlite3.connect(path)) as db, db:
        reviews = Approvals(db)
        assert reviews.active(actor=ACTOR) == [result]
        with pytest.raises(ApprovalUnavailable):
            reviews.decide(offer.id, actor=ACTOR, reviewer=READER, accept=False)
        with pytest.raises(ApprovalUnavailable):
            reviews.execute(offer.id, actor="other", apply=lambda _: pytest.fail("wrong actor"))
        assert reviews.execute(offer.id, actor=ACTOR, apply=lambda item: item.call) == hold()
        with pytest.raises(ApprovalUnavailable):
            reviews.execute(offer.id, actor=ACTOR, apply=lambda _: pytest.fail("duplicate"))
        assert not reviews.active(actor=ACTOR)


@pytest.mark.parametrize(
    "result", ["expired", "revoked", "declined", "approved_expired", "clock_reversed"]
)
def test_invalidated_review_never_changes_a_resource(result):
    t = 10
    with closing(sqlite3.connect(":memory:")) as db, db:
        reviews = Approvals(db, clock=lambda: t)
        item = reviews.propose(ACTOR, READER, hold(), lifetime=8)
        if result != "expired":
            reviews.decide(item.id, actor=ACTOR, reviewer=READER, accept=result != "declined")
        if result == "revoked":
            reviews.cancel(item.id, actor=ACTOR, reviewer=READER)
        if result.endswith("expired"):
            t = 18
        if result == "clock_reversed":
            t = 9
        assert not reviews.active(actor=ACTOR)
        with pytest.raises(ApprovalUnavailable):
            reviews.execute(item.id, actor=ACTOR, apply=lambda _: pytest.fail("invalid"))
        t = 19
        assert reviews.prune() == 1


async def test_failure_even_when_caught_by_the_host_restores_approval_and_effects():
    with closing(sqlite3.connect(":memory:")) as db, db:
        db.execute("CREATE TABLE holds(book INTEGER)")
        reviews = Approvals(db)
        item = reviews.propose(ACTOR, READER, hold(), lifetime=60)
        reviews.decide(item.id, actor=ACTOR, reviewer=READER, accept=True)

        def fail(_):
            db.execute("INSERT INTO holds VALUES (9)")
            raise RuntimeError("unavailable")

        async def asynchronous(_):
            pytest.fail("should never run")

        for effect, error in (
            (fail, RuntimeError),
            (asynchronous, TypeError),
            (lambda r: asynchronous(r), TypeError),
        ):
            with pytest.raises(error):
                reviews.execute(item.id, actor=ACTOR, apply=effect)
            assert not db.execute("SELECT * FROM holds").fetchall()
            assert reviews.active(reviewer=READER)[0].status == "approved"

        def act(record):
            db.execute("INSERT INTO holds VALUES (?)", (record.call.params["books"][0]["id"],))

        reviews.execute(item.id, actor=ACTOR, apply=act)
        assert db.execute("SELECT * FROM holds").fetchall() == [(9,)]
