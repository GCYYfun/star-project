"""World-owned time and rules. No model, character behavior or UI."""

from dataclasses import dataclass

from pydantic import Field, ValidationError
from star_world_protocol import Envelope, Payload


class Dusk(Payload):
    kind = "harbor.dusk.v1"
    day: int = Field(gt=0)


class LightLamp(Payload):
    kind = "harbor.light-lamp.v1"
    day: int = Field(gt=0)


class Arrival(Payload):
    kind = "harbor.arrival.v1"
    ship: str = Field(min_length=1, max_length=64)
    pier: str = Field(min_length=1, max_length=64)
    day: int = Field(gt=0)


@dataclass
class Harbor:
    keeper: str
    day: int = 0
    lit: bool = False

    def dusk(self) -> Dusk:
        self.day += 1
        self.lit = False
        return Dusk(day=self.day)

    def apply(self, event: Envelope) -> bool:
        if event.sender != self.keeper or event.kind != LightLamp.kind:
            return False
        try:
            action = event.decode(LightLamp)
        except ValidationError:
            return False
        if action.day != self.day or self.lit:
            return False
        self.lit = True
        return True

    def dock(self, ship: str, pier: str) -> Arrival:
        if not self.lit:
            raise ValueError("the harbor is dark")
        return Arrival(ship=ship, pier=pier, day=self.day)
