"""A self-contained third-party SWP service. Only public package APIs are used."""

import argparse
import asyncio
from contextlib import asynccontextmanager
from pathlib import Path
from secrets import token_urlsafe
from tempfile import TemporaryDirectory

from pydantic import Field
from star_gateway import HTTP, InteractionQUIC, gateway, hub_app
from star_world_protocol import (
    Action,
    Client,
    Credential,
    Hub,
    Interaction,
    Operation,
    Payload,
    RejectAction,
    Topic,
    quic,
)


class Inspect(Payload):
    kind = "station.inspect.v2"
    point: str = Field(min_length=1, max_length=32)


class Reading(Payload):
    kind = "station.reading.v1"
    point: str
    level: int = Field(ge=0, le=100)


INSPECT = Operation.of(Inspect, Reading, "Read a water station.")
READINGS = Topic.of(Reading, "A new water level reading.")


async def inspect(action: Action, query: Inspect) -> Reading:
    if query.point != "bay":
        raise RejectAction("Unknown station.")
    await action.accepted("Sampling")
    await action.running({"text": "Measuring water level"})
    return Reading(point=query.point, level=68)


@asynccontextmanager
async def network(binding: str, directory: Path):
    """Temporary credentials, port and server. The peer code below is binding-independent."""
    keys = {name: token_urlsafe(32) for name in ("station", "visitor")}
    hub = Hub(
        [Credential(name, token, frozenset(keys.keys() - {name})) for name, token in keys.items()]
    )
    if binding in ("quic", "pb1"):
        encoding = quic.Encoding.PROTOBUF if binding == "pb1" else quic.Encoding.JSON
        cert, key = quic.local_certificate(directory)
        listener = InteractionQUIC(hub, 0, quic.ServerTLS(cert, key), encoding)
    elif binding == "ws":
        listener = HTTP(hub_app(hub), 0)
    else:
        raise ValueError("select ws, quic or pb1")

    async with gateway(protocol=listener) as ports:
        port = ports["protocol"]

        def connect(name: str, **options) -> Interaction:
            if binding == "ws":
                return Client(
                    f"ws://127.0.0.1:{port}/swp", identity=name, token=keys[name], **options
                )
            target = quic.Target("127.0.0.1", port, cert)
            return quic.Client(
                target, identity=name, token=keys[name], encoding=encoding, **options
            )

        yield connect


async def run(binding: str):
    with TemporaryDirectory() as folder:
        async with (
            asyncio.timeout(10),
            network(binding, Path(folder)) as connect,
            connect("station", tools=[INSPECT.bind(inspect)], events=[READINGS.emits()]) as station,
            connect("visitor", events=[READINGS.accepts()]) as visitor,
        ):
            call = await INSPECT.start(visitor, "station", Inspect(point="bay"), intent="inspect")
            async for step in call:
                print(step["sequence"], step["status"])
            sample = INSPECT.decode(await call.result())
            await READINGS.emit(station, "visitor", sample, refs=[call.action_id])
            packet = await visitor.next_event()
            print(packet.sender, READINGS.decode(packet))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("binding", choices=("ws", "quic", "pb1"))
    asyncio.run(run(parser.parse_args().binding))
