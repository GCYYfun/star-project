import pytest
from pydantic import ValidationError
from star_model import Echo, Model, Request


async def test_generate_matches_stream():
    model = Model(Echo())
    request = Request.prompt("你好")
    assert await model.generate(request) == "你好"
    assert [fragment async for fragment in model.stream(request)] == ["你好"]


def test_no_silent_option_dropping():
    with pytest.raises(ValidationError):
        Request.model_validate({"messages": [], "unknown": True})
