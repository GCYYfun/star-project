"""Compose feasible choices from one observation. Star Agent owns selection and execution."""

from collections.abc import Callable, Iterator
from pathlib import Path

from star_agent import Invocation, Observation, Opportunity, Profile, Turn

from . import commitments, routines
from .cast import FERRYMAN, KEEPER, REPLAY_WINDOW, WORLD
from .planning import units
from .situation import SAIL, SHARE, WORK, Situation


def character(actor: str) -> Profile:
    if actor not in (KEEPER, FERRYMAN):
        raise ValueError("Unknown resident")
    profile = Profile.load(Path(__file__).parent / "characters" / f"{actor}.toml")
    if profile.identity != actor:
        raise ValueError("Mismatched profile identity")
    # The retention guarantee belongs to the deployment, outside personality.
    return profile.model_copy(update={"replay_window": REPLAY_WINDOW})


def candidates(state: Situation, history: tuple[Turn, ...]) -> Iterator[Opportunity]:
    tasks = state.duties
    if not state.view.lit and state.actor.id == KEEPER:
        yield Opportunity(
            key="light",
            label="点亮航标，通知星渡号靠岸",
            urgent=True,
            gains={SAIL: 2},
            call=Invocation(peer=WORLD, name="harbor.light-lamp", params={"day": state.view.day}),
        )
    # A present visitor may receive a proposal during a conversation.
    if tasks.initiative.permit and not state.moving:
        yield from commitments.proposals(state, tasks.initiative.permit)
    if tasks.outing:
        yield from commitments.guide(state, tasks.outing)
        return
    if state.busy:
        return
    yield from routines.recover(state)
    if tasks.invitation:
        yield from commitments.respond(state, tasks.invitation)
    if state.view.pack.energy <= 1:
        return
    if opening := tasks.initiative.opening:
        yield from commitments.open_project(state, opening)
    elif state.project and state.unfinished:
        if tasks.can_call and units(state.project.remaining) > 2:
            yield commitments.coordinate(state, state.project)
        yield from routines.logistics(state, WORK)
    else:
        yield from routines.logistics(state, SHARE)
    yield from routines.explore(state, history)


def observe(state: Situation, recent: Callable[[int], list[Turn]]) -> Observation:
    # Load bounded experience only for optional patrols, never during transit.
    history = ()
    if state.patrol_pressure and not (state.busy or state.project or state.duties.outing):
        history = tuple(recent(64))
    return Observation(
        summary=state.summary(),
        needs=state.needs(),
        options=tuple(candidates(state, history)),
    )
