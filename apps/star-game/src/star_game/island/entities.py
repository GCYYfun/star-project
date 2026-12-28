"""Data shared by the world, its clients and the autonomous participants."""

from math import hypot
from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator
from star_world_protocol import Payload

type Role = Literal["agent", "human"]
type Material = Literal["wood", "stone", "berries", "crystal"]
type Verb = Literal["gather", "inspect", "rest", "eat", "plan", "build", "supply"]
type Identifier = Annotated[str, Field(min_length=1, max_length=128)]


class Record(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, frozen=True, allow_inf_nan=False)


class Heading(Record):
    x: float = Field(ge=-1, le=1)
    z: float = Field(ge=-1, le=1)


class Walk(Payload):
    """Walk to a landmark or character, walk to a point, or stop where you are."""

    kind = "world.walk.v1"
    x: float | None = None
    z: float | None = None
    target: Identifier | None = None
    stop: bool = False
    heading: Heading | None = None

    @model_validator(mode="after")
    def one_destination(self) -> Self:
        point = self.x is not None
        if (
            point != (self.z is not None)
            or sum((point, self.target is not None, self.heading is not None, self.stop)) != 1
        ):
            raise ValueError("请指定一个目的地。")
        return self


class Use(Payload):
    kind = "world.use.v1"
    site: Identifier
    verb: Verb


class Point(Record):
    x: float
    z: float

    def distance(self, other: Self) -> float:
        return hypot(other.x - self.x, other.z - self.z)

    def towards(self, other: Self, fraction: float) -> Self:
        return Point(
            x=self.x + (other.x - self.x) * fraction, z=self.z + (other.z - self.z) * fraction
        )


class Route(Record):
    """A polyline traversed at constant speed, using absolute server milliseconds."""

    start: int
    end: int
    points: list[Point] = Field(min_length=1)

    @classmethod
    def idle(cls, at: int, point: Point) -> Self:
        return cls(start=at, end=at, points=[point])

    def position(self, now: int) -> Point:
        if now >= self.end:
            return self.points[-1]
        if now <= self.start:
            return self.points[0]
        spans = list(zip(self.points[:-1], self.points[1:], strict=True))
        remaining = (
            sum(a.distance(b) for a, b in spans) * (now - self.start) / (self.end - self.start)
        )
        for a, b in spans:
            length = a.distance(b)
            if length > remaining:
                return a.towards(b, remaining / length)
            remaining -= length
        return self.points[-1]


class Items(Record):
    wood: int = Field(default=0, ge=0)
    stone: int = Field(default=0, ge=0)
    berries: int = Field(default=0, ge=0)
    crystal: int = Field(default=0, ge=0)

    def amount(self, material: Material) -> int:
        return getattr(self, material)

    def plus(self, other: Self) -> Self:
        return Items(**{key: n + getattr(other, key) for key, n in self.model_dump().items()})

    def less(self, other: Self) -> Self:
        return Items(**{key: n - getattr(other, key) for key, n in self.model_dump().items()})

    def portion(self, available: Self) -> Self:
        return Items(
            **{key: min(n, getattr(available, key)) for key, n in self.model_dump().items()}
        )

    @property
    def empty(self) -> bool:
        return not any(self.model_dump().values())


class Site(Record):
    id: str
    name: str
    point: Point
    radius: float = Field(gt=0)
    material: Material | None = None
    blueprint: Items | None = None
    discovery: bool = False
    north: bool = False

    def nearby(self, point: Point) -> bool:
        return self.point.distance(point) <= self.radius + 1.9


class Project(Record):
    site: str
    need: Items
    paid: Items = Items()
    planned: bool = False

    @property
    def completed(self) -> bool:
        return self.need == self.paid

    @property
    def remaining(self) -> Items:
        return self.need.less(self.paid)


class Actor(Record):
    id: str
    name: str
    role: Role
    route: Route
    activity: str
    until: int


class Fact(Record):
    id: int
    at: int
    actor: str
    site: str
    text: str


class Scene(Payload):
    """Complete public projection. Private inventories and contact data stay on the server."""

    kind = "world.scene.v1"
    now: int
    sites: list[Site]
    trees: list[Point]
    actors: list[Actor]
    ready: dict[str, int]
    projects: dict[str, Project]
    stores: Items
    facts: list[Fact]


class Backpack(Record):
    energy: int = Field(default=8, ge=0, le=8)
    items: Items = Items()
    found: list[str] = Field(default_factory=list)


class Perception(Record):
    scene: Scene
    self_id: str
    pack: Backpack
    pause_until: int


class Change(Record):
    text: str
    completed: bool = False
    contribution: Items = Items()
