import sqlite3
from contextlib import closing

import pytest
from star_link import Directory, History


def test_pagination_during_new_writes_and_private_cursors():
    with closing(sqlite3.connect(":memory:")) as db:
        directory = Directory(db)
        with db:
            for i in range(37):
                directory.append("a", "keeper", str(i), "game")
                directory.append("b", "keeper", "private", "link")
        cursor = directory.page("a", History(contact="keeper", limit=8))
        assert [item.text for item in cursor.lines] == [str(i) for i in range(29, 37)]
        assert cursor.older
        for owner, contact in (("b", "keeper"), ("a", "other")):
            with pytest.raises(ValueError):
                directory.page(owner, History(contact=contact, before=cursor.older))
        with db:
            directory.append("a", "keeper", "new", "link")
        older = directory.page("a", History(contact="keeper", before=cursor.older, limit=32))
        assert older.older is None
        assert [item.text for item in older.lines] == [str(i) for i in range(29)]
        with pytest.raises(ValueError):
            History(contact="keeper", limit=200)
