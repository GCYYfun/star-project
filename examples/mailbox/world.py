"""Run the example world and expose its public, bounded event history."""

import asyncio
import time
from collections import deque
from typing import Literal

from star_game import Harbor
from star_world_protocol.mailbox import Client

from .characters import KEEPER, PIER, SHIP


def _now_ms() -> int:
    return time.time_ns() // 1_000_000


class LiveHarbor:
    def __init__(self, interval: float):
        self.interval = interval
        self._harbor = Harbor(KEEPER)
        self._next_arrival: int | None = None
        self._events: deque[dict] = deque(maxlen=24)
        self._sequence = 0

    def _record(self, kind: Literal["dusk", "lit", "arrival"]) -> None:
        self._sequence += 1
        self._events.append(
            {"id": self._sequence, "kind": kind, "day": self._harbor.day, "at": _now_ms()}
        )

    def snapshot(self) -> dict:
        return {
            "day": self._harbor.day,
            "lit": self._harbor.lit,
            "ship": SHIP,
            "pier": PIER,
            "interval": self.interval,
            "now": _now_ms(),
            "nextArrival": self._next_arrival,
            "events": list(self._events),
        }

    async def run(self, world: Client) -> None:
        while True:
            dusk = self._harbor.dusk()
            self._record("dusk")
            await world.emit(KEEPER, dusk)
            while not self._harbor.lit:
                action = await world.receive()
                if self._harbor.apply(action):
                    self._record("lit")
                await world.ack(action)

            # This is an estimate only. Arrival is recorded when the world actually docks.
            self._next_arrival = _now_ms() + round(self.interval * 1000)
            await asyncio.sleep(self.interval)
            arrival = self._harbor.dock(SHIP, PIER)
            self._next_arrival = None
            self._record("arrival")
            await world.emit(KEEPER, arrival)
