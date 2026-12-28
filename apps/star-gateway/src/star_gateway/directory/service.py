"""An ordinary SWP tool provider. No client-supplied IDs are used for authorization."""

import time
from collections.abc import Awaitable, Callable
from contextvars import ContextVar

from star_world_protocol import AuthorizedExecutor, Invalid, Packet, Receipt

from .authority import Authority, Denied
from .contracts import ATTACH, DETACH, RENEW, Activation, Attach, Detach, Lease, Renew

type Probe = Callable[[str], Awaitable[bool]]


class _Negotiator(AuthorizedExecutor):
    """Discover the caller before starting the synchronous, atomic activation."""

    def __init__(self, *args, probe: Probe | None):
        super().__init__(*args)
        self.probe = probe
        self.speech = ContextVar("speech_supported", default=False)

    async def run(self, p: Packet, publish, *, validate=None) -> None:
        if not self.probe or p.content["name"] != ATTACH.name:
            return await super().run(p, publish, validate=validate)
        try:
            self.check(p.sender, ATTACH.name)
        except Denied as exc:
            raise Invalid(str(exc)) from None
        modules = p.content["params"].get("modules")
        # Never suspend the shared DB transaction on another peer's response.
        needed = isinstance(modules, list) and "speech" in modules
        token = self.speech.set(needed and await self.probe(p.sender))
        # The executor checks the connection again after discovery, even on replay.
        try:
            await super().run(p, publish, validate=validate)
        finally:
            self.speech.reset(token)


def _lease(epoch: int, deadline: int) -> Lease:
    now = time.time_ns() // 1_000_000
    return Lease(epoch=epoch, expires_at=deadline, renew_at=min(deadline, (now + deadline) // 2))


def executor(
    authority: Authority, binding: str, *, probe: Probe | None = None
) -> AuthorizedExecutor:
    def check(sender: str, operation: str):
        # A detached peer can retrieve the release receipt, never a prior activation.
        if operation != DETACH.name:
            authority.check_connection(binding, sender)

    def attach(ctx, req: Attach) -> Activation:
        modules = set(req.modules)
        required = set(req.required)
        if (
            len(modules) != len(req.modules)
            or len(required) != len(req.required)
            or not required <= modules
        ):
            raise Denied("invalid_modules")
        enabled = modules & authority.offered(binding, ctx.sender)
        if "scene" not in enabled or not provider.speech.get():
            enabled.discard("speech")
        if not enabled or required - enabled:
            raise Denied("missing_module")
        principal = authority.activate(binding, ctx.sender, enabled)
        return Activation(
            **_lease(principal.epoch, principal.expires_at).model_dump(),
            subject_id=principal.subject_id,
            name=principal.name,
            enabled=sorted(enabled),
            missing=sorted(modules - enabled),
            scopes=sorted(principal.scopes),
        )

    def renew(ctx, req: Renew) -> Lease:
        return _lease(req.epoch, authority.renew(binding, ctx.sender, req.epoch))

    def detach(ctx, req: Detach) -> Receipt:
        authority.release(binding, ctx.sender, req.epoch)
        return Receipt(text="released")

    provider = _Negotiator(
        authority.db,
        [
            ATTACH.bind(attach, atomic=True),
            RENEW.bind(renew, atomic=True),
            DETACH.bind(detach, atomic=True),
        ],
        check,
        probe=probe,
    )
    return provider
