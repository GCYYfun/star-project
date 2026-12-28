"""Bounded replay for streaming tools, with a completion-ordered expiry index."""

import time
from collections import deque
from dataclasses import dataclass, field

from .codec import dumps, loads, require

type Key = tuple[str, str, str]


@dataclass(slots=True)
class Record:
    key: Key
    body: str
    history: list[dict] = field(default_factory=list)
    size: int = 0
    held: int = 0
    reserved: int = 0
    finished: bool = False


class Replay:
    """Confined to one event loop. Methods never suspend during allocation."""

    def __init__(self, retention: float, count: int, capacity: int):
        self.retention = retention
        self.count = count
        self.capacity = capacity
        self.records: dict[Key, Record] = {}
        self._finished: deque[tuple[float, Key]] = deque()
        self.used = 0

    def find(self, key: Key, body: str) -> Record | None:
        cutoff = time.monotonic() - self.retention
        while self._finished and self._finished[0][0] < cutoff:
            _, expired = self._finished.popleft()
            self.release(self.records[expired])
        record = self.records.get(key)
        if record:
            require(record.body == body, "action_conflict")
        return record

    def begin(self, record: Record):
        # An error can contain up to 1024 characters, escaped to at most six
        # bytes each. The caller controls the size of the reference itself.
        reserve = 8192 + len(dumps([record.key[2]]).encode())
        held = len(record.body.encode()) + reserve
        require(
            len(self.records) < self.count and self.used + held <= self.capacity,
            "resource_limit",
        )
        record.held = held
        record.reserved = reserve
        self.used += held
        self.records[record.key] = record

    def append(self, record: Record, result: dict, *, final: bool = False):
        require(not record.finished, "already_finished")
        wire = dumps(result)
        length = len(wire.encode())
        change = length - (record.reserved if final else 0)
        require(
            record.size + length < 4 * 1024 * 1024 and self.used + change <= self.capacity,
            "resource_limit",
        )
        record.history.append(loads(wire))
        record.size += length
        record.held += change
        self.used += change
        if final:
            record.finished = True
            record.reserved = 0
            self._finished.append((time.monotonic(), record.key))

    def release(self, record: Record):
        self.used -= record.held
        del self.records[record.key]
