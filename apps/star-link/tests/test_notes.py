import sqlite3
from contextlib import closing

import pytest
from star_link import Directory, History


def test_notes_are_owner_and_contact_scoped_and_forgetting_removes_previous_context(tmp_path):
    with closing(sqlite3.connect(tmp_path / "notes")) as db:
        book = Directory(db)
        with db:
            for owner, contact in (("one", "gardener"), ("two", "gardener"), ("one", "pilot")):
                book.append(owner, contact, "私信", "game", mine=True)
                assert book.notes.save(owner, contact, "我喜欢苹果")
                assert book.notes.save(owner, contact, "我喜欢苹果")
                assert book.notes.save(owner, contact, "我的暗号是绿灯")
                book.append(owner, contact, "你喜欢苹果。", "link")
            assert book.notes.relevant("one", "gardener", "我喜欢什么？")[0] == "我喜欢苹果"
            code, fruit = book.notes.read("one", "gardener").entries
            assert not book.notes.forget("two", "gardener", fruit.id)
            assert not book.notes.forget("one", "pilot", fruit.id)
            assert book.notes.forget("one", "gardener", fruit.id)
            assert book.notes.read("one", "gardener").entries == [code]
            book.append("one", "gardener", "hello", "link", mine=True)
        assert [row["text"] for row in book.context("one", "gardener")] == ["hello"]
        assert len(book.page("one", History(contact="gardener")).lines) == 3
        assert len(book.context("two", "gardener")) == len(book.context("one", "pilot")) == 2
        other = Directory(db)
        assert other.notes.read("one", "gardener").entries == [code]


def test_no_silent_eviction_or_side_effect_after_transaction_rollback():
    with closing(sqlite3.connect(":memory:")) as db:
        book = Directory(db)
        for i in range(book.notes.capacity):
            assert book.notes.save("one", "member", str(i))
        assert not book.notes.save("one", "member", "overflow")
        db.rollback()
        assert not book.notes.read("one", "member").entries


def test_note_limits_preserve_the_full_notebook():
    with closing(sqlite3.connect(":memory:")) as db:
        notes = Directory(db).notes
        for invalid in ("  ", "x" * 1001):
            with pytest.raises(ValueError, match="invalid_note"):
                notes.save("one", "member", invalid)
        assert notes.save("one", "member", "x" * 1000)
        for index in range(31):
            assert notes.save("one", "member", str(index))
        full = notes.read("one", "member")
        assert len(full.entries) == full.capacity == 32
        assert notes.save("one", "member", " 0 ")
        assert not notes.save("one", "member", "another")
        assert notes.read("one", "member") == full
