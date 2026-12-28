"""Per-session capability observations. Views never grant execution rights."""

import asyncio
from collections.abc import Callable
from copy import deepcopy
from dataclasses import dataclass, field
from typing import TYPE_CHECKING

from .capabilities import _validator
from .codec import Invalid, check_catalog, check_delta, dumps, require, schemas, type_reference, uid

if TYPE_CHECKING:
    from .peer import Interaction

type ChangeHandler = Callable[[str, dict, dict | None], None]
GROUPS = ("tools", "events")


def _key(item: dict) -> tuple:
    return item["name"], item["revision"], item.get("direction")


def _reference(item: dict) -> dict:
    return {k: item[k] for k in ("name", "revision", "direction") if k in item}


def difference(view: dict, current: dict) -> dict | None:
    added, removed = {}, {}
    for group in GROUPS:
        before = {_key(item): item for item in view[group]}
        after = {_key(item): item for item in current[group]}
        for k in before.keys() & after.keys():
            require(
                dumps(before[k], canonical=True) == dumps(after[k], canonical=True),
                "revision_conflict",
            )
        added[group] = [v for k, v in after.items() if k not in before]
        removed[group] = [_reference(v) for k, v in before.items() if k not in after]
    if not any((*added.values(), *removed.values())):
        return None
    return dict(
        watch_id=view["watch_id"],
        base_version=view["version"],
        version=view["version"] + 1,
        added=added,
        removed=removed,
    )


def apply_delta(view: dict, delta: dict) -> dict:
    require(view["version"] == delta["base_version"], "version_gap")
    result = {"watch_id": view["watch_id"], "version": delta["version"]}
    for group in GROUPS:
        entries = {_key(item): item for item in view[group]}
        for ref in delta["removed"][group]:
            require(entries.pop(_key(ref), None) is not None, "unknown_removal")
        for item in delta["added"][group]:
            require(_key(item) not in entries, "duplicate_capability")
            entries[_key(item)] = item
        result[group] = list(entries.values())
    return result


@dataclass
class Observation:
    handler: ChangeHandler | None
    id: str = field(default_factory=uid)
    view: dict | None = None
    early: list[dict] = field(default_factory=list)
    overflow: bool = False


class Watches:
    def __init__(self, owner: "Interaction") -> None:
        self.owner = owner
        self.published: dict[str, dict] = {}
        self.observed: dict[str, Observation] = {}
        self._sending = asyncio.Lock()

    def clear(self) -> None:
        self.published.clear()
        self.observed.clear()

    def forget(self, peer: str) -> None:
        self.published.pop(peer, None)
        self.observed.pop(peer, None)

    def answer(self, peer: str, request: dict) -> dict:
        method = request["method"]
        if method not in ("watch", "unwatch"):
            return self.owner.catalog.respond(request, sender=peer)
        if not self.owner.watch_enabled:
            return {
                "error": {
                    "code": "unsupported_operation",
                    "message": "Capability watch not negotiated.",
                }
            }
        watch_id = request["input"]["watch_id"]
        previous = self.published.get(peer)
        if method == "unwatch":
            if previous and previous["watch_id"] == watch_id:
                self.published.pop(peer)
            return {"output": {"watch_id": watch_id}}
        if not previous and len(self.published) >= self.owner._limit:
            return {"error": {"code": "resource_limit", "message": "Too many observations."}}
        # No await between filtering and installing the snapshot. A replacement
        # detaches a slow consumer's previous generation in this direction only.
        view = dict(watch_id=watch_id, version=0, **self._snapshot(peer))
        self.published[peer] = view
        return {"output": view}

    def _snapshot(self, peer: str) -> dict:
        return deepcopy(self.owner.catalog.respond({"method": "list"}, sender=peer)["output"])

    async def publish(self, peers: tuple[str, ...]) -> dict[str, dict]:
        result = {}
        async with self._sending:
            for peer in dict.fromkeys(peers or tuple(self.published)):
                before = self.published.get(peer)
                if before is None:
                    continue
                current = self._snapshot(peer)
                delta = difference(before, current)
                if not delta:
                    continue
                check_delta(delta, native=self.owner._known.native)
                p = self.owner.packet(peer, "capability", "changed", delta)
                self.owner._remember(p, self.owner._report)
                await self.owner.send(p)
                if self.published.get(peer) is before:
                    self.published[peer] = dict(
                        watch_id=before["watch_id"], version=delta["version"], **current
                    )
                result[peer] = deepcopy(delta)
        return result

    def _pin(self, peer: str, view: dict) -> None:
        catalog = {k: view[k] for k in GROUPS}
        check_catalog(catalog, native=self.owner._known.native)
        for group in GROUPS:
            for item in catalog[group]:
                for schema in schemas(item):
                    if not type_reference(schema):
                        _validator(dumps(schema, canonical=True))
        self.owner._known.learn(peer, {}, catalog)

    def _notify(self, peer: str, obs: Observation, delta: dict | None) -> None:
        if obs.handler:
            try:
                obs.handler(peer, deepcopy(obs.view), deepcopy(delta))
            except Exception as exc:
                self.owner._report(exc)

    async def open(self, peer: str, handler: ChangeHandler | None) -> dict:
        require(self.owner.watch_enabled, "unsupported_operation")
        require(peer not in self.observed or self.observed[peer].view is not None, "busy")
        require(peer in self.observed or len(self.observed) < self.owner._limit, "resource_limit")
        obs = self.observed[peer] = Observation(handler)
        return await self._baseline(peer, obs)

    async def _baseline(self, peer: str, obs: Observation) -> dict:
        try:
            for attempt in range(2):
                try:
                    return await self._snapshot_and_drain(peer, obs)
                except Invalid as exc:
                    if attempt or str(exc) not in (
                        "version_gap",
                        "unknown_removal",
                        "duplicate_capability",
                    ):
                        raise
                    obs.id = uid()
                    obs.early.clear()
                    obs.overflow = False
        except BaseException:
            if self.observed.get(peer) is obs:
                self.observed.pop(peer)
            raise

    async def _snapshot_and_drain(self, peer: str, obs: Observation) -> dict:
        baseline = await self.owner._capability_request(peer, "watch", {"watch_id": obs.id})
        require(self.observed.get(peer) is obs, "watch_cancelled")
        # QUIC EXCHANGE and DELIVERY use different streams. Fold changes
        # already received into the baseline before exposing a view.
        self._pin(peer, baseline)
        require(not obs.overflow, "version_gap")
        for delta in obs.early:
            if delta["version"] > baseline["version"]:
                baseline = apply_delta(baseline, delta)
                self._pin(peer, baseline)
        obs.early.clear()
        obs.view = baseline
        return deepcopy(baseline)

    def receive(self, peer: str, delta: dict) -> None:
        obs = self.observed.get(peer)
        if not obs or obs.id != delta["watch_id"]:
            return
        if obs.view is None:
            if len(obs.early) < self.owner._limit:
                obs.early.append(deepcopy(delta))
            else:
                obs.overflow = True
            return
        if delta["version"] <= obs.view["version"]:
            return
        try:
            updated = apply_delta(obs.view, delta)
            self._pin(peer, updated)
        except Invalid as exc:
            if str(exc) != "version_gap":
                self.owner._report(exc)
            # Replace immediately to coalesce gaps and ignore stale deliveries.
            fresh = self.observed[peer] = Observation(obs.handler)
            self.owner._spawn(self._recover(peer, fresh))
            return
        obs.view = updated
        self._notify(peer, obs, delta)

    async def _recover(self, peer: str, obs: Observation) -> None:
        if self.observed.get(peer) is not obs:
            return
        try:
            await self._baseline(peer, obs)
        except Exception as exc:
            self.owner._report(exc)
        else:
            self._notify(peer, obs, None)

    async def cancel(self, peer: str) -> None:
        if obs := self.observed.pop(peer, None):
            await self.owner._capability_request(peer, "unwatch", {"watch_id": obs.id})
