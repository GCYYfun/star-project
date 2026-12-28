"""A deliberately public projection of a resident's recent observable intentions."""

from pydantic import BaseModel, ConfigDict
from star_agent import Agent
from star_world_protocol import Operation, Payload


class ReadPlans(Payload):
    kind = "resident.journal.v1"


class Forecast(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)
    time: int
    goal: str
    done: int
    total: int
    following: list[str]
    continued: bool


class Journal(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)
    forecasts: list[Forecast]


JOURNAL = Operation.of(
    ReadPlans,
    Journal,
    "Read the resident's recent plans and observed progress. Forecasts can change.",
)


def read_plans(agent: Agent) -> Journal:
    forecasts = []
    for turn in agent.recent(5):
        if goal := turn.intention:
            chosen = next(item for item in turn.alternatives if item.key == turn.key)
            forecasts.append(
                Forecast(
                    time=int(turn.time * 1000),
                    goal=goal.label,
                    done=goal.done,
                    total=goal.total,
                    following=[step.label for step in goal.next_steps],
                    continued=chosen.continuation,
                )
            )
    return Journal(forecasts=forecasts)
