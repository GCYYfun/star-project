"""Decision inputs are reproducible. Only an authorized executor can apply a choice."""

import sqlite3
from contextlib import closing

import pytest
from star_benchmarks.suites.fieldwork import Fieldwork
from star_game import Reading
from star_harbor.duties import Duties
from star_harbor.expedition import Offer
from star_harbor.opportunities import observe
from star_harbor.proposals import Initiative, Opening
from star_harbor.situation import Situation


@pytest.mark.parametrize(
    "assignment,proposal,offer,expected",
    [
        (None, Initiative(permit="private-proposal-id"), None, "propose_bridge"),
        (
            None,
            Initiative(opening=Opening(site="bridge", invitation="private-opening-id")),
            None,
            "visit_bridge",
        ),
        (None, Initiative(), Offer("private-offer-id", "ferryman", "bridge"), "decline_help"),
        ("bridge", Initiative(), None, "coordinate"),
    ],
)
def test_choices_are_repeatable_and_keep_private_arguments_out_of_descriptions(
    assignment, proposal, offer, expected
):
    with closing(sqlite3.connect(":memory:")) as db:
        world = Fieldwork(db)
        if assignment:
            world.commission(assignment, "keeper")
        view = world.island.perceive("keeper", set(world.residents), world.now)
        tasks = Duties(
            assignment=assignment,
            initiative=proposal,
            invitation=offer,
            can_call=assignment is not None,
            outing=None,
        )
        snapshot = Situation(Reading(**view.model_dump(), day=1, lit=True), tasks)
        original = snapshot.view.model_dump()
        changes = db.total_changes
        first = observe(snapshot, world.residents["keeper"].recent)
        second = observe(snapshot, world.residents["keeper"].recent)
        assert first == second
        assert db.total_changes == changes
        assert snapshot.view.model_dump() == original
        assert "private-" not in first.summary
        assert all("private-" not in option.label for option in first.options)
        keys = {option.key for option in first.options}
        assert len(keys) == len(first.options)
        assert expected in keys
        if proposal.permit:
            assert "propose_beacon" not in keys  # the northern shore isn't reachable yet
            action = next(option.call for option in first.options if option.key == expected)
            assert action.params["permit"] == proposal.permit
