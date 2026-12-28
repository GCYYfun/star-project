"""Public role descriptions and the private contracts between residents."""

import tomllib
from importlib.resources import files

from pydantic import BaseModel, ConfigDict, Field
from star_game import Point
from star_link import Contact
from star_world_protocol import Payload

ASSISTANT, KEEPER, FERRYMAN, WORLD = "assistant", "keeper", "ferryman", "world"
SHIP, PIER = "星渡号", "东三号码头"
REPLAY_WINDOW = 7 * 86400 - 100


class Resident(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, frozen=True)
    berth: float = Field(ge=0, le=1)
    spawn: Point
    name: str = Field(min_length=1)
    title: str = Field(min_length=1)
    bio: str = Field(min_length=1)


def residents() -> dict[str, Resident]:
    data = tomllib.loads(files(__package__).joinpath("world.toml").read_text(encoding="utf-8"))
    if data.keys() != {KEEPER, FERRYMAN}:
        raise ValueError("Harbor requires keeper and ferryman")
    return {key: Resident.model_validate(data[key]) for key in (KEEPER, FERRYMAN)}


RESIDENTS = residents()
POSITIONS = {key: resident.berth for key, resident in RESIDENTS.items()}
ROLES = {
    ASSISTANT: Contact(
        ASSISTANT, "个人助手", "Star Link", "可以替你联系守塔人、查询船讯、安排提醒。"
    ),
    **{key: Contact(key, r.name, r.title, r.bio) for key, r in RESIDENTS.items()},
}


class ChatJob(Payload):
    kind = "resident.dialogue.v1"
    owner: str
    text: str
    source: str
    line_id: str


class Ask(Payload):
    kind = "resident.ask.v2"
    line_id: str
    owner: str
    action: str


class Reply(Payload):
    kind = "resident.reply.v2"
    line_id: str
    owner: str
    text: str


class Coordinate(Payload):
    """An invitation contains no human identity or conversation."""

    kind = "resident.coordinate.v1"
    site: str


class AnswerHelp(Payload):
    """A reply commits only the named invitation, even if the same site is reopened."""

    kind = "resident.answer-help.v1"
    offer: str
    accept: bool


class FollowLight(Payload):
    kind = "resident.follow-light.v1"
    light: str


class CheckBeacon(Payload):
    kind = "resident.check-beacon.v1"
    light: str


class Sighting(Payload):
    kind = "resident.sighting.v1"
    light: str
