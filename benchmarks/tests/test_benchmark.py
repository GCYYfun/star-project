"""Check independent, concurrent action streams without timing-dependent thresholds."""

import pytest
from star_benchmarks.suites import transport
from star_benchmarks.suites.transport import measure


@pytest.mark.parametrize("binding", ["ws", "quic", "pb1"])
async def test_matching_parallel_results(binding):
    report = await measure(binding, count=25, concurrency=4)
    assert report.count == 25 and report.concurrency == 4
    assert report.calls_per_second > 0
    assert 0 < report.p50_ms <= report.p95_ms <= report.p99_ms


@pytest.mark.parametrize("total,workers", [(0, 1), (10, 0), (11, 12), (100, 17), (10001, 4)])
async def test_reject_unbounded_load(total, workers):
    with pytest.raises(ValueError):
        await measure("ws", total, workers)


async def test_wrong_reading_is_not_a_performance_sample(monkeypatch):
    async def wrong_reading(action, query):
        await action.accepted("Sampling")
        await action.running({"text": "Measuring water level"})
        return transport.Reading(point=query.point, level=67)

    monkeypatch.setattr(transport, "inspect", wrong_reading)
    with pytest.raises(RuntimeError, match="invalid station response"):
        await measure("ws", count=2, concurrency=1)
