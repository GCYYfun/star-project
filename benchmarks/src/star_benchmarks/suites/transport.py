"""Loopback comparison of complete, verified SWP actions through an actual Hub."""

import argparse
import asyncio
import json
import math
from dataclasses import asdict, dataclass
from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter

from star_world_protocol import Action, Catalog, Executor, Interaction, Operation, Payload

from ..adapters.loopback import loopback


class Inspect(Payload):
    kind = "benchmark.inspect.v1"
    point: str


class Reading(Payload):
    kind = "benchmark.reading.v1"
    point: str
    level: int


INSPECT = Operation.of(Inspect, Reading, "Read a fixed calibration sample.")


async def inspect(action: Action, query: Inspect) -> Reading:
    await action.accepted("Sampling")
    await action.running({"text": "Measuring water level"})
    return Reading(point=query.point, level=68)


@dataclass(frozen=True)
class Result:
    binding: str
    count: int
    concurrency: int
    calls_per_second: float
    p50_ms: float
    p95_ms: float
    p99_ms: float


async def sample(peer: Interaction) -> float:
    started = perf_counter()
    call = await INSPECT.start(peer, "station", Inspect(point="bay"), intent="inspect")
    updates = [step async for step in call]
    result = INSPECT.decode(await call.result())
    elapsed = (perf_counter() - started) * 1000
    order = [(s["sequence"], s["status"]) for s in updates]
    if (
        order != [(0, "accepted"), (1, "running"), (2, "completed")]
        or any(s["refs"] != [call.action_id] for s in updates)
        or result != Reading(point="bay", level=68)
    ):
        raise RuntimeError("invalid station response")
    return elapsed


async def measure(binding: str, count: int = 1000, concurrency: int = 8) -> Result:
    if not 1 <= concurrency <= min(16, count) or count > 10000:
        raise ValueError("require 1 <= concurrency <= 16 and concurrency <= count <= 10000")
    # Retain every measured request, including the warm-up. No eviction or
    # change to deployment defaults is needed for this isolated provider.
    station = Executor(Catalog([INSPECT.bind(inspect)]), max_records=count + concurrency)
    times = []

    async def worker(peer, index):
        for _ in range(index, count, concurrency):
            times.append(await sample(peer))

    with TemporaryDirectory() as directory:
        async with loopback(binding, Path(directory), station) as visitor:
            await visitor.list_capabilities("station")
            for _ in range(concurrency):
                await sample(visitor)
            start = perf_counter()
            async with asyncio.TaskGroup() as tasks:
                for lane in range(concurrency):
                    tasks.create_task(worker(visitor, lane))
            elapsed = perf_counter() - start
    if len(times) != count:
        raise RuntimeError("incomplete measurement")
    times.sort()

    def percentile(p):
        return round(times[math.ceil(count * p) - 1], 3)

    return Result(
        binding,
        count,
        concurrency,
        round(count / elapsed, 2),
        percentile(0.50),
        percentile(0.95),
        percentile(0.99),
    )


async def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--count", type=int, default=1000)
    parser.add_argument("--concurrency", type=int, default=8)
    parser.add_argument("--binding", choices=("ws", "quic", "pb1"))
    args = parser.parse_args()
    for binding in [args.binding] if args.binding else ("ws", "quic", "pb1"):
        result = await measure(binding, args.count, args.concurrency)
        print(json.dumps(asdict(result)), flush=True)


if __name__ == "__main__":
    asyncio.run(main())
