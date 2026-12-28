"""Player-side interaction over the optional local mailbox."""

from pydantic import Field
from star_world_protocol import Payload, mailbox


class Watch(Payload):
    kind = "harbor.watch.v1"
    ship: str = Field(min_length=1, max_length=64)


class Promise(Payload):
    kind = "harbor.promise.v1"
    text: str


async def ask_keeper(player: mailbox.Client, keeper: str, ship: str) -> str:
    request = await player.emit(keeper, Watch(ship=ship))
    while True:
        reply = await player.receive()
        await player.ack(reply)
        if reply.sender == keeper and reply.reply_to == request.id:
            return reply.decode(Promise).text
