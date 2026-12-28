"""The island supplies perception and receives feedback. Star Agent owns the lifecycle."""

from functools import partial
from typing import TYPE_CHECKING

from star_agent import Agent, Sample, Turn, Wake
from star_game import Player, now_ms
from star_world_protocol import Interaction

from .cast import POSITIONS, WORLD
from .duties import DUTIES, ReadDuties
from .opportunities import character, observe
from .situation import Situation

if TYPE_CHECKING:
    from .society import Society


def report(turn: Turn) -> dict:
    """No input parameters, conversation history, credentials or prompts are published."""
    return dict(
        time=int(turn.time * 1000),
        goal=turn.goal,
        action=turn.label,
        alternatives=[alt.label for alt in turn.alternatives[:6]],
        source=turn.source,
        confidence=turn.confidence,
        status=turn.status,
        result=turn.result,
    )


class Inhabitants:
    def __init__(self, society: "Society"):
        self.society = society
        self.minds = {
            actor: Agent(
                society.db,
                character(actor),
                society.model,
                self.observe,
                agenda=society.agendas[actor],
                reflect=partial(self.reflect, actor),
                initial_delay=1.5,
            )
            for actor in POSITIONS
            if actor in society.roles
        }

    def restore(self):
        """One-time handoff of scheduled observations from the previous island deployment."""
        db = self.society.db
        old = db.execute(
            """SELECT actor,id,json_extract(event,'$.data.signal') FROM agenda
               WHERE json_extract(event,'$.kind')='resident.round.v1'"""
        ).fetchall()
        for actor, key, signal in old:
            if actor not in self.minds:
                continue
            if key != "round" or signal is not None:
                self.wake(actor, key, signal)
            # Each Agent arms its own persistent clock when it connects.
            db.execute("DELETE FROM agenda WHERE actor=? AND id=?", (actor, key))

    def wake(self, actor: str, key: str, signal: int | None = None) -> None:
        event = (
            Wake(cause="dusk", data={"day": signal})
            if signal is not None
            else Wake(cause="invitation")
        )
        self.minds[actor].wake(key, event)

    async def observe(self, peer: Interaction, wake: Wake) -> Sample:
        view = await Player(peer, WORLD).sense()
        if wake.cause == "dusk" and (view.lit or wake.data["day"] != view.day):
            return Sample(None)
        tasks = await DUTIES.invoke(peer, WORLD, ReadDuties(), intent="check my commitments")
        scene = Situation(view, tasks)
        seen = observe(scene, self.minds[peer.identity].recent)
        moving = (scene.actor.route.end - now_ms()) / 1000
        if moving > 0:
            delay = min(6, moving + 0.12)
        elif tasks.outing:
            delay = 1
        elif tasks.assignment or tasks.initiative.opening:
            delay = 1.4
        else:
            delay = 3.2 if seen.options else 4.5
        return Sample(seen, delay)

    def reflect(self, actor: str, choice: Turn):
        self.society.db.execute(
            "INSERT INTO duties(actor,activity,round) VALUES(?,?,1) "
            "ON CONFLICT(actor) DO UPDATE SET activity=excluded.activity,round=round+1",
            (actor, choice.label if choice.status == "completed" else "重新观察周围"),
        )
        self.society.accounts.activity_changed.set()
