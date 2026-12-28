"""Enforce the service's current authorization before SWP can replay a private receipt."""

from collections.abc import Callable

from .capabilities import Catalog
from .codec import Invalid
from .execution import Executor, RejectAction


class AuthorizedExecutor(Executor):
    def __init__(self, db, tools, check: Callable[[str, str], object]):
        super().__init__(Catalog(tools), db)
        self.check = check

    async def run(self, p, publish, *, validate=None):
        try:
            self.check(p.sender, p.content["name"])
        except RejectAction as exc:
            # Refuse delivery, including lookup of a previously successful outcome.
            raise Invalid(str(exc)) from None
        await super().run(p, publish, validate=validate)
