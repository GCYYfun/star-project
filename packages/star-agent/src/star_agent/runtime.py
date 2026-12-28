"""A persistent, interruptible SWP agent. The host supplies its perception of a domain."""

import math
import sqlite3
import time
from collections.abc import Awaitable, Callable
from contextlib import nullcontext
from dataclasses import dataclass

from pydantic import Field, JsonValue
from star_model import Model
from star_world_protocol import Interaction, Payload

from .agenda import Agenda, Commit, Job, PendingAction, Plan
from .autonomy.contracts import Observation, Profile, Turn
from .autonomy.runtime import Proactive
from .delivery import OnFailure


class Wake(Payload):
    kind = "agent.wake.v1"
    cause: str = Field(default="clock", min_length=1, max_length=128)
    data: dict[str, JsonValue] = Field(default_factory=dict)


@dataclass(frozen=True, slots=True)
class Sample:
    """A domain can defer the next observation while a previous move is in progress."""

    observation: Observation | None
    after: float = 3.0

    def __post_init__(self):
        if not math.isfinite(self.after) or self.after <= 0:
            raise ValueError("observation delay must be finite and positive")


type Observe = Callable[[Interaction, Wake], Awaitable[Sample]]
type Reflect = Callable[[Turn], None]


class Agent:
    """Drive a profile on a connected peer. Durable work survives replacing the peer."""

    _tick = "agent.clock"
    _lane = "agent.autonomy"

    def __init__(
        self,
        db: sqlite3.Connection,
        profile: Profile,
        model: Model,
        observe: Observe,
        *,
        reflect: Reflect | None = None,
        agenda: Agenda | None = None,
        initial_delay: float = 0,
    ):
        if not math.isfinite(initial_delay) or initial_delay < 0:
            raise ValueError("invalid initial delay")
        self.mind = Proactive(db, profile, model)
        self.agenda = agenda or Agenda(db, profile.identity, replay_window=profile.replay_window)
        if self.agenda.identity != profile.identity or self.agenda.db is not db:
            raise ValueError("use the same identity and database for the agenda and agent")
        self.observe = observe
        self.reflect = reflect
        self.initial_delay = initial_delay
        self._generation = 0

    @property
    def identity(self) -> str:
        return self.agenda.identity

    def interrupt(self):
        """Invalidate the current perception or decision, without cancelling a submitted call."""
        self._generation += 1
        self.mind.interrupt()

    def recent(self, limit=10) -> list[Turn]:
        return self.mind.recent(limit)

    @property
    def calls_today(self) -> int:
        return self.mind.calls_today

    def wake(self, key: str, signal: Wake):
        """Coalesce an outstanding external signal by key. Join the caller's transaction."""
        if not key:
            raise ValueError("empty wake key")
        db = self.agenda.db
        with nullcontext() if db.in_transaction else db:
            self.agenda.schedule("agent.signal." + key, self._lane, signal)
        self.interrupt()

    def _arm(self, delay: float):
        self.agenda.schedule(self._tick, self._lane, Wake(), when=time.time() + delay)

    async def _cycle(self, peer: Interaction, job: Job) -> Commit:
        ticket = job.event.id
        turn = await self.mind.recover(peer, ticket=ticket)
        delay = 0.25
        if turn is None:
            generation = self._generation
            sample = await self.observe(peer, job.event.decode(Wake))
            if generation == self._generation:
                delay = sample.after
                if sample.observation is not None:
                    turn = await self.mind.turn(peer, sample.observation, ticket=ticket)
        if turn and turn.status == "unknown":
            # The same durable job is retried with the same ticket, before later wakes.
            raise PendingAction()

        def commit():
            if turn and self.reflect:
                self.reflect(turn)
            if turn and turn.ticket != ticket:
                # Reconciled a pending call from a prior runtime. Keep the new trigger.
                self.agenda.schedule(job.id, self._lane, job.event.decode(Wake))
            elif job.id == self._tick:
                self._arm(delay)

        return commit

    async def run(
        self, peer: Interaction, *, plan: Plan | None = None, on_failure: OnFailure | None = None
    ):
        """Stop on disconnection. The host owns network lifetimes, credentials and reconnection."""
        if peer.identity != self.identity:
            raise ValueError("wrong peer")
        if self.agenda.db.in_transaction:
            raise RuntimeError("run after committing initialization")
        with self.agenda.db:
            self._arm(self.initial_delay)

        async def route(job: Job):
            if job.lane == self._lane:
                return await self._cycle(peer, job)
            if plan is None:
                raise ValueError("unhandled domain job")
            return await plan(job)

        await self.agenda.run(peer, route, on_failure=on_failure)
