"""Verify a session boundary and a durable action boundary independently, on real sockets."""

import asyncio
import sqlite3
from contextlib import closing

import pytest
from star_gateway import HTTP, InteractionQUIC, gateway, hub_app
from star_world_protocol import (
    Backoff,
    Client,
    Connector,
    Credential,
    Hub,
    Operation,
    Payload,
    quic,
)


class Deposit(Payload):
    kind = "camp.deposit.v1"
    wood: int


class Inventory(Payload):
    kind = "camp.inventory.v1"
    total: int


DEPOSIT = Operation.of(Deposit, Inventory, "Deliver material to the camp")


@pytest.mark.parametrize("mode", ["ws", "json1", "pb1"])
async def test_one_session_at_a_time_and_one_write_across_sessions(tmp_path, mode):
    hub = Hub(
        [
            Credential("worker", "worker-key", frozenset({"camp"})),
            Credential("camp", "camp-key", frozenset({"worker"})),
        ]
    )
    if mode == "ws":
        listener = HTTP(hub_app(hub), 0)
    else:
        cert, key = quic.local_certificate(tmp_path)
        encoding = quic.Encoding(mode)
        listener = InteractionQUIC(hub, 0, quic.ServerTLS(cert, key), encoding)

    def client(name, **options):
        options.update(identity=name, token=name + "-key")
        if mode == "ws":
            return Client(f"ws://127.0.0.1:{ports['swp']}/swp", **options)
        target = quic.Target("127.0.0.1", ports["swp"], cert)
        return quic.Client(target, encoding=encoding, **options)

    with closing(sqlite3.connect(":memory:")) as db:
        db.execute("CREATE TABLE deposit(wood INTEGER)")

        def deposit(_, request):
            db.execute("INSERT INTO deposit VALUES (?)", (request.wood,))
            return Inventory(total=db.execute("SELECT sum(wood) FROM deposit").fetchone()[0])

        replies = []
        states = []

        async def work(peer):
            states.append("start")
            try:
                assert (await peer.list_capabilities("camp"))["tools"][0]["name"] == DEPOSIT.name
                # The application chooses to reconcile its known job number.
                # A connector must never invent a replacement action_id.
                call = await DEPOSIT.start(
                    peer, "camp", Deposit(wood=3), action_id="project-1", intent="supply"
                )
                replies.append(await call.result())
                if len(replies) == 1:
                    await hub.disconnect("worker")
                    await peer.next_event()
            finally:
                await asyncio.sleep(0)
                states.append("stop")

        async with (
            asyncio.timeout(15),
            gateway(swp=listener) as ports,
            client("camp", tools=[DEPOSIT.bind(deposit, atomic=True)], db=db),
        ):
            await Connector(lambda: client("worker"), backoff=Backoff(retries=1)).run(work)
        assert states == ["start", "stop", "start", "stop"]
        assert len(replies) == 2 and replies[0] == replies[1]
        assert DEPOSIT.decode(replies[1]) == Inventory(total=3)
        assert db.execute("SELECT wood FROM deposit").fetchall() == [(3,)]
