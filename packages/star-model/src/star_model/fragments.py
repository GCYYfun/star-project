"""Bound and correlate parallel argument fragments within one provider response."""

import json
from dataclasses import dataclass, field

from .functions import MAX_ARGUMENTS, MAX_CALLS, Call, decode
from .runtime import ModelError


@dataclass
class _Pending:
    id: str
    name: str
    item_id: str | None
    parts: list[str] = field(default_factory=list)
    size: int = 0
    complete: Call | None = None


def _same(left: dict, right: dict) -> bool:
    # JSON object order and whitespace have no significance. bool is not int.
    return json.dumps(left, sort_keys=True) == json.dumps(right, sort_keys=True)


class Fragments:
    def __init__(self):
        self._entries: dict[int, _Pending] = {}

    def __len__(self):
        return len(self._entries)

    def __contains__(self, index: int):
        return index in self._entries

    def finish_sequence(self) -> tuple[Call, ...]:
        """Chat Completions uses consecutive call indices, unlike Responses."""
        if not self or sorted(self._entries) != list(range(len(self))):
            raise ModelError("incomplete_function")
        for index in self._entries:
            self.end(index)
        return self.results()

    def start(self, index: int, key: str, name: str, *, item_id: str | None = None):
        if (
            type(index) is not int
            or index < 0
            or not isinstance(key, str)
            or not key
            or not isinstance(name, str)
            or not name
            or item_id is not None
            and (
                not isinstance(item_id, str)
                or not item_id
                or any(e.item_id == item_id for e in self._entries.values())
            )
            or index in self._entries
            or len(self._entries) >= MAX_CALLS
            or any(e.id == key for e in self._entries.values())
        ):
            raise ModelError("invalid_function_start")
        self._entries[index] = _Pending(key, name, item_id)

    def add(self, index: int, delta: str, *, key=None, name=None, item_id=None):
        entry = self._entry(index, item_id)
        if (
            entry.complete
            or (key is not None and key != entry.id)
            or (name is not None and name != entry.name)
            or not isinstance(delta, str)
        ):
            raise ModelError("invalid_function_delta")
        if delta:
            entry.size += len(delta.encode())
            if entry.size > MAX_ARGUMENTS:
                raise ModelError("function_arguments_too_large")
            entry.parts.append(delta)

    def _entry(self, index, item_id):
        if type(index) is not int or index not in self._entries:
            raise ModelError("unknown_function_index")
        entry = self._entries[index]
        if entry.item_id != item_id:
            raise ModelError("mismatched_function_item")
        return entry

    def end(self, index, *, item_id=None, arguments=None, empty=None):
        entry = self._entry(index, item_id)
        if entry.complete:
            raise ModelError("duplicate_function_end")
        raw = "".join(entry.parts)
        content = raw or arguments or empty
        if not content:
            raise ModelError("incomplete_function")
        obj = decode(content)
        if arguments is not None and raw and raw != arguments and not _same(obj, decode(arguments)):
            raise ModelError("mismatched_arguments")
        entry.complete = Call(id=entry.id, name=entry.name, arguments=obj)
        entry.parts.clear()

    def confirm(self, index: int, item_id: str, call: Call):
        entry = self._entry(index, item_id)
        if (
            not entry.complete
            or entry.name != call.name
            or entry.id != call.id
            or not _same(entry.complete.arguments, call.arguments)
        ):
            raise ModelError("mismatched_function_item")

    def results(self) -> tuple[Call, ...]:
        items = []
        for index in sorted(self._entries):
            call = self._entries[index].complete
            if call is None:
                raise ModelError("incomplete_function")
            items.append(call)
        return tuple(items)
