"""A client session owns its CONTROL stream and correlates both forms of failure."""

import asyncio
from contextlib import AsyncExitStack, suppress

from ..interaction.calls import DeliveryError, OutcomeUnknown, RemoteError
from ..interaction.codec import WATCH_VERSION, Invalid, Packet, require
from . import messages
from .encoding import Binding, Encoding
from .framing import Kind, frame, read_frame
from .transport import dial


class Channel:
    def __init__(
        self, target, binding: Binding, hello: Packet, activity, on_error, on_close, budget
    ):
        self.target = target
        self.binding = binding
        self.alpn = binding.alpn
        self.hello = hello
        self.activity = activity
        self.on_error = on_error
        self.on_close = on_close
        self.budget = budget
        self.stack = AsyncExitStack()
        self.pending = {}
        self.stopped = asyncio.Event()

    async def __aenter__(self):
        try:
            async with asyncio.timeout(self.budget):
                conn = self.conn = await self.stack.enter_async_context(
                    dial(self.target, self.alpn, self.activity, lambda _: self.on_close())
                )
                self.stream = conn.open(Kind.CONTROL, self.binding.encode(self.hello))
                self.reader = conn.incoming[self.stream]
                response = self.binding.decode(await read_frame(self.reader), request=self.hello)
                messages.pair(self.hello, response)
                if "error" in response.content:
                    raise DeliveryError(response.content["error"]["code"])
                output = response.content["output"]
                if self.binding.observation:
                    require(output == {}, "version_mismatch")
                else:
                    require(
                        output
                        in [
                            {"version": v}
                            for v in self.hello.content["input"]["versions"]
                            if v in ("0.4", WATCH_VERSION)
                        ],
                        "version_mismatch",
                    )
                self.watch_enabled = output.get("version") == WATCH_VERSION
                conn.ready.set()
                self.task = asyncio.create_task(self._control())
                self.keepalive = asyncio.create_task(self._heartbeat())
                return self
        except BaseException:
            await self.stack.aclose()
            raise

    async def _heartbeat(self):
        try:
            while not self.stopped.is_set():
                await asyncio.sleep(20)
                async with asyncio.timeout(self.budget):
                    await self.conn.ping()
        except (ConnectionError, TimeoutError):
            self.conn.close()

    async def __aexit__(self, *args):
        try:
            if not self.binding.observation and not self.conn.dead and not self.task.done():
                self.close_request = messages.query(
                    self.hello.sender, self.hello.recipient, "system", "close", {}
                )
                with suppress(ConnectionError, TimeoutError, ValueError):
                    self.conn.write(
                        self.stream, frame(self.binding.encode(self.close_request)), fin=True
                    )
                    async with asyncio.timeout(0.5):
                        await self.stopped.wait()
        finally:
            self.keepalive.cancel()
            self.task.cancel()
            await asyncio.gather(self.task, self.keepalive, return_exceptions=True)
            await self.stack.aclose()

    async def _control(self):
        try:
            while True:
                p = self.binding.decode(
                    await read_frame(self.reader), request=getattr(self, "close_request", None)
                )
                require(
                    p.recipient == self.hello.sender and p.sender == self.hello.recipient,
                    "control_source",
                )
                if p.verb == "response":
                    require(hasattr(self, "close_request"))
                    messages.pair(self.close_request, p)
                    break
                if p.verb == "notice" and p.content.get("event") == "closing":
                    break
                require(not self.binding.observation)
                messages.diagnostic(p)
                pending = self.pending.get(p.content["related_envelope_id"])
                if pending:
                    if not pending.done():
                        pending.set_result(p)
                else:
                    await self.on_error(p)
        except (Invalid, asyncio.IncompleteReadError, ConnectionError):
            pass
        finally:
            self.stopped.set()
            self.on_close()

    async def exchange(self, p):
        require(len(self.pending) < 64 and p.id not in self.pending, "busy")
        raw = self.binding.encode(p)
        report = self.pending[p.id] = asyncio.get_running_loop().create_future()
        response = asyncio.create_task(self.conn.exchange(raw, self.budget))
        try:
            async with asyncio.timeout(self.budget):
                await asyncio.wait([response, report], return_when=asyncio.FIRST_COMPLETED)
                if not report.done():
                    try:
                        reply = self.binding.decode(response.result(), request=p)
                    except asyncio.IncompleteReadError:
                        # A forwarding failure travels on CONTROL. Its FIN can arrive first.
                        await report
                    else:
                        messages.pair(p, reply, native=self.binding.encoding is Encoding.PROTOBUF)
                        return reply
                c = report.result().content
                if c["delivery"] == "not_forwarded":
                    raise DeliveryError(c["error"]["code"])
                raise OutcomeUnknown(c["error"]["code"])
        except TimeoutError:
            raise OutcomeUnknown(p.content["request_id"]) from None
        finally:
            self.pending.pop(p.id, None)
            response.cancel()
            await asyncio.gather(response, return_exceptions=True)

    async def request(self, recipient, family, method, args, request_id=None):
        p = messages.query(self.hello.sender, recipient, family, method, args, request_id)
        result = await self.exchange(p)
        if "error" in result.content:
            raise RemoteError(result.content["error"]["code"])
        return result.content["output"]
