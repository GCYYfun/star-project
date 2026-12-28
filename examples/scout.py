"""An independent island explorer. No access to the World database or application internals."""

import argparse
import asyncio
import json
import os
import sqlite3
from contextlib import closing
from pathlib import Path

from star_agent import Agent, Invocation, Observation, Opportunity, Profile, Sample, Turn, Wake
from star_game import Player, Reading, Use, Walk, api
from star_model import Echo, Model
from star_world_protocol import Backoff, Connector, Interaction, quic, websocket

PROFILE = Profile(
    identity="scout",
    description="在已开放的区域寻找新地标，抵达后实地调查。",
    values={"explore": 4.0},
    allow=frozenset({("world", op.name, op.revision) for op in (api.WALK, api.USE)}),
)


def options(view: Reading) -> tuple[Opportunity, ...]:
    scene = view.scene
    me = next(person for person in scene.actors if person.id == view.self_id)
    here = me.route.position(scene.now)
    choices = []
    for site in scene.sites:
        if not site.discovery or site.id in view.pack.found:
            continue
        if site.north and not scene.projects["bridge"].completed:
            continue
        near = site.nearby(here)
        operation = api.USE if near else api.WALK
        request = Use(site=site.id, verb="inspect") if near else Walk(target=site.id)
        choices.append(
            Opportunity(
                key=f"{operation.name}.{site.id}",
                label=("调查" if near else "前往") + site.name,
                call=Invocation(
                    peer="world",
                    name=operation.name,
                    revision=operation.revision,
                    params=request.model_dump(mode="json", exclude_none=True),
                ),
                gains={"explore": 1.5 if near else 1.0},
                cost=0.0 if near else min(2.0, here.distance(site.point) / 18),
            )
        )
    return tuple(choices)


def report(turn: Turn):
    public = dict(
        operation=turn.call.name,
        action=turn.label,
        choices=len(turn.alternatives),
        source=turn.source,
        status=turn.status,
        result=turn.result,
    )
    print(json.dumps(public, ensure_ascii=False), flush=True)


async def explore(peer: Interaction, db: sqlite3.Connection, *, stay: bool, goal: int | None):
    finished = asyncio.Event()

    async def observe(connection: Interaction, _: Wake) -> Sample:
        view = await Player(connection).sense()
        me = next(person for person in view.scene.actors if person.id == view.self_id)
        remaining = me.route.end - view.scene.now
        if remaining > 0:
            return Sample(None, after=remaining / 1000 + 0.05)
        candidates = options(view)
        if (goal is not None and len(view.pack.found) >= goal) or (not candidates and not stay):
            finished.set()
            return Sample(None)
        if not candidates:
            return Sample(None, after=5)
        return Sample(
            Observation(
                summary=f"已经调查 {len(view.pack.found)} 处地标。",
                needs={"explore": 1.0},
                options=candidates,
            ),
            after=0.4,
        )

    # A local policy is sufficient for this demonstration. The Agent owns
    # durable scheduling, scoring and action recovery, including while in motion.
    scout = Agent(db, PROFILE, Model(Echo()), observe, reflect=report)
    async with asyncio.TaskGroup() as tasks:
        agent = tasks.create_task(scout.run(peer))
        done = tasks.create_task(finished.wait())
        await asyncio.wait([agent, done], return_when=asyncio.FIRST_COMPLETED)
        if not finished.is_set() and not peer.closed:
            raise RuntimeError("scout stopped early")
        agent.cancel()
        done.cancel()


async def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("binding", choices=("ws", "quic", "pb1"))
    parser.add_argument("--port", type=int)
    parser.add_argument("--ca", type=Path, default=Path("localhost.crt"))
    parser.add_argument("--journal", type=Path, default=Path("scout.sqlite"))
    parser.add_argument("--limit", type=int, default=0, help="Stop after N new discoveries")
    parser.add_argument("--stay", action="store_true", help="Wait for more destinations")
    args = parser.parse_args()
    if args.limit < 0:
        parser.error("--limit must be nonnegative")
    credentials = dict(identity=PROFILE.identity, token=os.environ["STAR_SCOUT_TOKEN"])

    def connect():
        if args.binding == "ws":
            return websocket.Client(f"ws://127.0.0.1:{args.port or 8710}/swp", **credentials)
        return quic.Client(
            quic.Target("127.0.0.1", args.port or 8712, ca_file=args.ca),
            encoding=quic.Encoding.PROTOBUF if args.binding == "pb1" else quic.Encoding.JSON,
            **credentials,
        )

    goal = None

    async def visit(peer: Interaction):
        nonlocal goal
        if isinstance(peer, quic.Client):
            await peer.join("world")
        # Joining under the same principal restores its current route and pack.
        # Discoveries, unlike connection membership, survive a reconnect.
        player = Player(peer)
        await player.join("探路员")
        first = await player.sense()
        me = next(person for person in first.scene.actors if person.id == first.self_id)
        if me.role != "agent":
            raise RuntimeError("register scout as an agent")
        if args.limit and goal is None:
            goal = len(first.pack.found) + args.limit
        await explore(peer, db, stay=args.stay, goal=goal)
        if isinstance(peer, quic.Client) and not peer.closed:
            await peer.leave("world")

    with closing(sqlite3.connect(args.journal)) as db:
        policy = Backoff(retries=None) if args.stay else Backoff()
        await Connector(connect, backoff=policy).run(visit)


if __name__ == "__main__":
    asyncio.run(main())
