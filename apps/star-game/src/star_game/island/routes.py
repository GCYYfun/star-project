"""Short unobstructed walks are direct. Detours use a cached grid and line-of-sight smoothing."""

from functools import lru_cache
from heapq import heappop, heappush
from itertools import pairwise
from math import atan2, ceil, cos, hypot, pi, sin

from .entities import Heading, Point, Route
from .terrain import BARRIERS, on_land, walkable

type Cell = tuple[int, int]


def approach(
    start: Point, goal: Point, radius: float, bridge: bool, occupied: tuple[Point, ...] = ()
) -> Point:
    """Prefer the near side, keeping adjacent travellers within reach of the same site."""

    def clear_of_people(point: Point) -> bool:
        return all(point.distance(other) >= 1.15 for other in occupied)

    if start.distance(goal) <= radius + 1.05 and clear_of_people(start):
        return start
    heading = atan2(start.z - goal.z, start.x - goal.x)
    for distance in (radius + 0.85, radius + 1.75):
        for step in range(32):
            angle = heading + (-1 if step % 2 else 1) * ((step + 1) // 2) * pi / 16
            x, z = goal.x + cos(angle) * distance, goal.z + sin(angle) * distance
            if walkable(x, z, bridge):
                candidate = Point(x=x, z=z)
                if clear_of_people(candidate):
                    return candidate
    raise ValueError("附近没有能落脚的地方。")


def clear(a: Point, b: Point, bridge: bool) -> bool:
    dx, dz = b.x - a.x, b.z - a.z
    length2 = dx * dx + dz * dz
    if length2 == 0:
        return walkable(a.x, a.z, bridge)
    for cx, cz, radius2 in BARRIERS:
        x, z = cx - a.x, cz - a.z
        along = min(1, max(0, (x * dx + z * dz) / length2))
        if (x - dx * along) ** 2 + (z - dz * along) ** 2 < radius2:
            return False
    steps = ceil(a.distance(b) * 4)
    return all(on_land(a.x + dx * i / steps, a.z + dz * i / steps, bridge) for i in range(1, steps))


def steer(start: Point, heading: Heading, bridge: bool, speed: float) -> Point:
    """Direct input travels at most 350 ms without refresh. Never auto-route around a wall."""
    length = hypot(heading.x, heading.z)
    if not length:
        return start
    scale = 0.35 * speed / length
    end = Point(x=start.x + heading.x * scale, z=start.z + heading.z * scale)
    if walkable(end.x, end.z, bridge) and clear(start, end, bridge):
        return end
    left, right = 0.0, 1.0
    for _ in range(9):
        mid = (left + right) / 2
        p = start.towards(end, mid)
        if walkable(p.x, p.z, bridge) and clear(start, p, bridge):
            left = mid
        else:
            right = mid
    return start.towards(end, left)


def centre(cell: Cell) -> Point:
    return Point(x=cell[0], z=cell[1])


def attachment(point: Point, bridge: bool) -> Cell:
    cells = [
        (x, z)
        for x in range(round(point.x) - 1, round(point.x) + 2)
        for z in range(round(point.z) - 1, round(point.z) + 2)
    ]
    for cell in sorted(cells, key=lambda p: hypot(p[0] - point.x, p[1] - point.z)):
        if walkable(*cell, bridge) and clear(point, centre(cell), bridge):
            return cell
    raise ValueError("这里过不去，请换一个落脚点。")


@lru_cache(maxsize=4096)
def neighbours(cell: Cell, bridge: bool) -> tuple[tuple[Cell, float], ...]:
    x, z = cell
    origin = centre(cell)
    return tuple(
        ((x + i, z + j), hypot(i, j))
        for i in (-1, 0, 1)
        for j in (-1, 0, 1)
        if (i or j)
        and walkable(x + i, z + j, bridge)
        and clear(origin, centre((x + i, z + j)), bridge)
    )


def detour(start: Point, end: Point, bridge: bool) -> list[Point]:
    source, target = attachment(start, bridge), attachment(end, bridge)
    queue = [(0.0, source)]
    parent: dict[Cell, Cell] = {}
    cost = {source: 0.0}
    while queue:
        _, current = heappop(queue)
        if current == target:
            reverse = [end, centre(target)]
            while current != source:
                current = parent[current]
                reverse.append(centre(current))
            points = [start]
            for step in reversed(reverse):
                if step == points[-1]:
                    continue
                while len(points) > 1 and clear(points[-2], step, bridge):
                    points.pop()
                points.append(step)
            return points
        for cell, weight in neighbours(current, bridge):
            trial = cost[current] + weight
            if trial >= cost.get(cell, float("inf")):
                continue
            cost[cell] = trial
            parent[cell] = current
            estimate = hypot(cell[0] - target[0], cell[1] - target[1])
            heappush(queue, (trial + estimate, cell))
    raise ValueError("这里还没通路。")


def travel(start: Point, end: Point, bridge: bool, at: int, speed: float) -> Route:
    if abs(end.x) > 22 or abs(end.z) > 30 or not walkable(end.x, end.z, bridge):
        raise ValueError("那边无法落脚，请选择岛上的空地。")
    if start.distance(end) < 0.01:
        return Route.idle(at, start)
    path = [start, end] if clear(start, end, bridge) else detour(start, end, bridge)
    duration = ceil(sum(a.distance(b) for a, b in pairwise(path)) * 1000 / speed)
    return Route(start=at, end=at + duration, points=path)
