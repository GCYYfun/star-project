"""Invitations, promises and actions have different owners and lifetimes."""

from contextlib import closing

import pytest
from star_agent import Proactive
from star_game import Backpack, Reading, now_ms
from star_harbor.duties import Duties
from star_harbor.expedition import Offer
from star_harbor.opportunities import character, observe
from star_harbor.proposals import Initiative
from star_harbor.situation import Situation
from star_harbor.society import Society
from star_model import Echo, Model


class Receiver:
    async def call(self, target, name, revision, intent, params, *, action_id):
        assert target == "ferryman" and name == "resident.answer-help"
        assert set(params) == {"offer", "accept"}
        assert params["offer"] == "o1"
        return {"status": "completed", "data": {"text": "ok"}}


@pytest.mark.parametrize(("energy", "expect"), [(8, True), (3, False)])
async def test_invited_resident_can_choose_using_its_own_needs(tmp_path, energy, expect):
    with closing(Society(tmp_path, Model(Echo()), 0, 10)) as society:
        world = society.port.island
        view = world.perceive("keeper", {"ferryman"}, now_ms())
        reading = Reading(
            **view.model_copy(update={"pack": Backpack(energy=energy)}).model_dump(),
            day=1,
            lit=True,
        )
        mind = Proactive(society.db, character("keeper"), society.model)
        tasks = Duties(
            assignment=None,
            can_call=False,
            invitation=Offer("o1", "ferryman", "bridge"),
            outing=None,
            initiative=Initiative(),
        )
        seen = observe(Situation(reading, tasks), mind.recent)
        decision = await mind.turn(Receiver(), seen, ticket="respond")
        assert decision.call.params["accept"] is expect
        assert {"accept_help", "decline_help"} <= {a.key for a in decision.alternatives}
        assert not society.island.parties.assignments("keeper")


def test_proposal_alone_is_not_participation_and_revoke_invalidates_it(tmp_path):
    with closing(Society(tmp_path, Model(Echo()), 0, 10)) as society, society.db:
        group = society.island.parties

        def request(key):
            society.db.execute("INSERT INTO partnerships VALUES ('user','ferryman','bridge',1,0)")
            group.coordinate("ferryman", "keeper", "bridge", key)
            assert not group.pending_call("ferryman", "bridge")
            assert group.invitation("keeper").id == key
            assert group.assignments("keeper") == []

        request("a")
        group.forget("user", "ferryman")
        request("b")
        with pytest.raises(ValueError):
            group.answer("ferryman", "keeper", "a", True)
        group.answer("ferryman", "keeper", "b", False)
        assert group.assignments("keeper") == []
        assert not group.pending_call("ferryman", "bridge")
        group.forget("user", "ferryman")
        request("c")
        group.answer("ferryman", "keeper", "c", True)
        assert group.assignments("keeper") == ["bridge"]
        group.forget("user", "ferryman")
        assert group.assignments("keeper") == []
