"""Search a domain's hypothetical states without granting execution authority."""

import heapq
import math
from collections.abc import Callable, Hashable, Iterable
from dataclasses import dataclass
from itertools import count


@dataclass(frozen=True, slots=True)
class Transition[S: Hashable, A]:
    state: S
    step: A
    cost: float

    def __post_init__(self):
        if not math.isfinite(self.cost) or self.cost < 0:
            raise ValueError("transition costs must be finite and nonnegative")


@dataclass(frozen=True, slots=True)
class Path[A]:
    steps: tuple[A, ...]
    cost: float


class SearchLimit(Exception):
    """The planning budget was exhausted. Reachability remains unknown."""


def shortest_plan[S: Hashable, A](
    start: S,
    expand: Callable[[S], Iterable[Transition[S, A]]],
    satisfied: Callable[[S], bool],
    *,
    budget: int = 512,
) -> Path[A] | None:
    """Return a minimum-cost plan or None for a proven dead end.

    Bound generated transitions, even when a state has unbounded successors. Use
    insertion order as the tie breaker. Neither the states nor actions need an order.
    """
    if type(budget) is not int or budget < 1:
        raise ValueError("the planning budget must be a positive integer")
    counter = count()
    frontier = [(0.0, next(counter), start)]
    best = {start: 0.0}
    parent: dict[S, tuple[S, A]] = {}
    while frontier:
        cost, _, state = heapq.heappop(frontier)
        if cost > best[state]:
            continue
        if satisfied(state):
            steps = []
            while state != start:
                state, step = parent[state]
                steps.append(step)
            return Path(tuple(reversed(steps)), cost)
        for edge in expand(state):
            budget -= 1
            if budget < 0:
                raise SearchLimit("transition budget exceeded")
            total = cost + edge.cost
            if not math.isfinite(total):
                raise ValueError("path cost overflow")
            if total < best.get(edge.state, math.inf):
                best[edge.state] = total
                parent[edge.state] = (state, edge.step)
                heapq.heappush(frontier, (total, next(counter), edge.state))
    return None
