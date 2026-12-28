"""Bounded, identity-scoped windows over a durable timeline.

A cursor is the opaque ID of a visible message. It encodes no other user's activity.
"""

import sqlite3
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field
from star_world_protocol import Payload


class History(Payload):
    kind = "link.history.v1"
    contact: str = Field(min_length=1, max_length=96)
    before: str | None = Field(default=None, min_length=1, max_length=96)
    limit: int = Field(default=20, ge=1, le=32)


class Line(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, frozen=True)
    id: str
    contact: str
    text: str
    time: int
    mine: bool
    source: Literal["game", "link", "system"]


class Page(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, frozen=True)
    lines: list[Line]
    older: str | None


def read(db: sqlite3.Connection, owner: str, query: History) -> Page:
    params = [owner, query.contact]
    cursor = ""
    if query.before is not None:
        row = db.execute(
            "SELECT seq FROM timeline WHERE owner=? AND contact=? AND id=?",
            (owner, query.contact, query.before),
        ).fetchone()
        if row is None:
            raise ValueError("未知的历史位置。")
        cursor = " AND seq<?"
        params.append(row[0])
    rows = db.execute(
        "SELECT id,content,source,at,mine FROM timeline WHERE owner=? AND contact=?"
        + cursor
        + " ORDER BY seq DESC LIMIT ?",
        (*params, query.limit + 1),
    ).fetchall()
    lines = [
        Line(id=key, text=text, contact=query.contact, time=stamp, mine=bool(mine), source=source)
        for key, text, source, stamp, mine in reversed(rows[: query.limit])
    ]
    return Page(lines=lines, older=lines[0].id if len(rows) > query.limit else None)
