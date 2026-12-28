"""Optional proposals and explicit agreements between residents and visitors."""

from collections.abc import Iterator

from star_agent import Intention, Invocation, Opportunity, Step
from star_game import Project, Site, journey

from .cast import FERRYMAN, KEEPER, ROLES, WORLD
from .expedition import Offer
from .proposals import Opening
from .situation import PROPOSE, SOCIAL, TOUR, WORK, Situation


def proposals(state: Situation, permit: str) -> Iterator[Opportunity]:
    """Knowing a site's history can increase its value, never grant permission."""
    actor = state.actor.id
    projects = (
        ("bridge", "tower", "开通去北岸的路", 1.8 if actor == KEEPER else 1.2),
        (
            "shelter",
            "mill",
            "在东边增设休息处",
            1.6 + 0.4 * bool(state.missing.berries) + 0.4 * (actor == FERRYMAN),
        ),
        ("beacon", "ruin", "点亮北岸", 2.1),
    )
    for key, clue, purpose, gain in projects:
        site = state.sites[key]
        if state.view.scene.projects[key].planned or not state.accessible(site):
            continue
        if clue in state.view.pack.found:
            gain += 0.6
        yield Opportunity(
            key=f"propose_{key}",
            label=f"提议建造{site.name}，{purpose}",
            gains={PROPOSE: gain},
            cost=0.025 * state.here.distance(site.point),
            call=Invocation(
                peer=WORLD, name="project.suggest", params={"site": key, "permit": permit}
            ),
        )


def _visit(
    site: Site,
    *,
    travel: bool,
    purpose: str,
    label: str,
    finish: Step,
    action: Invocation,
    goal: str,
    gain: float,
) -> Opportunity:
    """Offer the next step only. Arrival must be checked in a future observation."""
    step = Step(key=f"visit_{site.id}", label=f"前往{site.name}{purpose}") if travel else finish
    plan = Intention(
        key=finish.key,
        label=label,
        done=0,
        total=1,
        next_steps=(finish,) if travel else (),
    )
    call = (
        Invocation(peer=WORLD, name="world.walk", params={"target": site.id}) if travel else action
    )
    return Opportunity(
        key=step.key, label=step.label, gains={goal: gain}, call=call, intention=plan
    )


def open_project(state: Situation, opening: Opening) -> Iterator[Opportunity]:
    site = state.sites[opening.site]
    if not state.view.scene.projects[site.id].planned:
        yield _visit(
            site,
            travel=not site.nearby(state.here),
            purpose="开工",
            label=f"履约建造{site.name}",
            finish=Step(key=f"open_{site.id}", label=f"在{site.name}开工"),
            action=Invocation(
                peer=WORLD, name="project.open", params={"invitation": opening.invitation}
            ),
            goal=WORK,
            gain=2.4,
        )


def guide(state: Situation, brief: journey.Brief) -> Iterator[Opportunity]:
    trip = brief.journey
    expired = state.view.scene.now >= trip.deadline
    if trip.stage == "invited":
        if not expired:
            for key in brief.sites:
                site = state.sites[key]
                interest = 0.4 if key not in state.view.pack.found else 0
                if (state.actor.id, key) in {(KEEPER, "tower"), (FERRYMAN, "marker")}:
                    interest += 0.45
                yield Opportunity(
                    key=f"guide_{key}",
                    label=f"带旅人去{site.name}",
                    gains={TOUR: 2.4 + interest},
                    cost=min(2, state.here.distance(site.point) * 0.04),
                    call=Invocation(
                        peer=WORLD, name="outing.choose", params={"journey": trip.id, "site": key}
                    ),
                )
        occupied = state.project or state.duties.invitation or state.view.pack.energy <= 2
        yield Opportunity(
            key="decline_tour",
            label="结束过期的邀约" if expired else "婉拒这次探险",
            gains={TOUR: 3.9 if occupied else 0.5},
            call=Invocation(
                peer=WORLD, name="outing.choose", params={"journey": trip.id, "site": None}
            ),
        )
        return

    if trip.stage == "waiting" and not (brief.remote or brief.joined or expired):
        return
    if trip.stage == "travelling" and state.busy and not expired:
        return
    site = state.sites[trip.site]
    yield _visit(
        site,
        travel=trip.stage == "travelling" and not (expired or site.nearby(state.here)),
        purpose="赴约",
        label=f"与旅人在{site.name}会合",
        finish=Step(key=f"join_{site.id}", label=f"确认{site.name}的探险进度"),
        action=Invocation(peer=WORLD, name="outing.arrive", params={"journey": trip.id}),
        goal=TOUR,
        gain=2.5,
    )


def coordinate(state: Situation, project: Project) -> Opportunity:
    other = FERRYMAN if state.actor.id == KEEPER else KEEPER
    return Opportunity(
        key="coordinate",
        label=f"邀请{ROLES[other].name}一起修建{state.sites[project.site].name}",
        gains={SOCIAL: 2.6},
        call=Invocation(peer=other, name="resident.coordinate", params={"site": project.site}),
    )


def respond(state: Situation, offer: Offer) -> Iterator[Opportunity]:
    busy = state.project is not None and state.project.site != offer.site
    tired = state.view.pack.energy <= 3
    name = state.sites[offer.site].name
    lead = ROLES[offer.lead].name
    for accept in (True, False):
        if accept:
            label = f"答应{lead}，一起建造{name}"
            gain = 1.25 if busy or tired else 3.1
        else:
            label = f"婉拒{lead}的{name}邀约"
            gain = 3.5 if busy or tired else 0.45
        yield Opportunity(
            key="accept_help" if accept else "decline_help",
            label=label,
            gains={SOCIAL: gain},
            call=Invocation(
                peer=offer.lead,
                name="resident.answer-help",
                params={"offer": offer.id, "accept": accept},
            ),
        )
