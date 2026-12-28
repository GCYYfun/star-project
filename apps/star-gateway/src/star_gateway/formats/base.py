"""Small wire values shared by more than one HTTP dialect."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, StrictBool
from star_model import Call, Request


class Native(Request):
    stream: StrictBool = False

    def normalize(self) -> Request:
        return Request(**self.model_dump(exclude={"stream"}))

    def render(self, text: str, calls: tuple[Call, ...] = ()) -> dict:
        result = {"model": self.model, "text": text}
        if calls:
            result["calls"] = [call.model_dump(exclude_none=True) for call in calls]
        return result


class Schema(BaseModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)


class TextPart(Schema):
    text: str = Field(min_length=1)


class Block(TextPart):
    type: Literal["text"]


def join(content: str | tuple[TextPart, ...]) -> str:
    return content if isinstance(content, str) else "".join(part.text for part in content)


class TextFormat(Schema):
    model: str = Field(min_length=1)
    stream: StrictBool = False
