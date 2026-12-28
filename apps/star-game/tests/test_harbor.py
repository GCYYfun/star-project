import pytest
from star_game import Harbor, LightLamp
from star_world_protocol import Envelope


def test_only_current_keeper_can_light_harbor_once_per_day():
    world = Harbor("ac")
    day = world.dusk()
    with pytest.raises(ValueError):
        world.dock("A", "B")
    assert not world.apply(Envelope.create("player", "world", LightLamp(day=day.day)))
    action = Envelope.create("ac", "world", LightLamp(day=day.day))
    assert world.apply(action)
    assert not world.apply(action)
    assert world.dock("A", "B").day == 1
    world.dusk()
    assert not world.apply(action)
