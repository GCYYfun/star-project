"""Only this process owns the beacon. Both bindings see the same world."""

from contextlib import asynccontextmanager

from star_world_protocol import Action, RejectAction, WorldClient, quic

from .contracts import CHANGED, LIGHT, READ, Light, Read, State


class Beacon:
    def __init__(self, operator: str):
        self.operator = operator
        self.state = State(level=0, revision=0)

    def read(self, action: Action, request: Read) -> State:
        return self.state

    @asynccontextmanager
    async def serve(self, client: WorldClient, *, writable: bool = True):
        async def light(action: Action, request: Light) -> State:
            # Capability discovery alone never authorizes a change.
            if action.sender != self.operator or not writable:
                raise RejectAction("operator_required")
            state = State(level=request.level, revision=self.state.revision + 1)
            self.state = state
            await CHANGED.emit(peer, action.sender, state, refs=[action.id])
            return state

        options = {}
        if client.endpoint.binding == "quic":
            options["membership"] = quic.Membership("Welcome to the beacon.")
        async with client.connect(
            tools=[READ.bind(self.read), LIGHT.bind(light)], events=[CHANGED.emits()], **options
        ) as peer:
            yield peer
