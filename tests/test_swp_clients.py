"""Out-of-process role interaction with no Star Game, Star Link or Star Agent imports."""

import json

import pytest
from star_world_protocol import SUBPROTOCOL, quic

from examples.swp.run import run


@pytest.mark.parametrize(
    ("mode", "protocols", "level"),
    [
        ("ws", [SUBPROTOCOL], 1),
        ("json1", [quic.INTERACTION], 4),
        ("pb1", [quic.INTERACTION_PB1], 8),
        ("mixed", [SUBPROTOCOL, quic.INTERACTION_PB1], 10),
    ],
)
async def test_human_agent_world_receipts_and_effects(mode, protocols, level):
    run_result = await run(mode, level)
    assert run_result["protocols"] == protocols
    assert run_result["before"] == {"level": 0, "revision": 0}
    assert run_result["progress"] == ["accepted", "running", "completed"]
    assert run_result["outcome"] == run_result["replayed_outcome"]
    report = run_result["report"]
    assert report["state"] == {"level": level, "revision": 1}
    assert report["text"] == f"信标已点亮，亮度 {level}，世界版本 1。"
    assert len({run_result["task"], report["world_action"], report["world_event"]}) == 3
    assert run_result["revoked"]
    assert "token" not in json.dumps(run_result)
