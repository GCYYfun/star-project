"""Exercise migration on a generated database without opening any user's local save."""

import sqlite3
from contextlib import closing

from star_game import HarborView
from star_harbor.cast import Ask, Reply
from star_harbor.society import Society
from star_model import Echo, Model
from star_world_protocol import Envelope, Payload


class LegacyRound(Payload):
    kind = "resident.round.v1"
    signal: int | None = None


def test_old_save_joins_the_world_and_clocks_are_handed_over_once(tmp_path):
    with closing(sqlite3.connect(tmp_path / "space.sqlite")) as db, db:
        db.executescript("""
            CREATE TABLE residents(id TEXT PRIMARY KEY,name TEXT,x REAL);
            INSERT INTO residents VALUES ('person','归帆',0.25);
            CREATE TABLE outbox(seq INTEGER PRIMARY KEY,actor TEXT,body TEXT);
            CREATE TABLE pending(owner TEXT,actor TEXT,PRIMARY KEY(owner,actor));
            CREATE TABLE agenda(
                seq INTEGER PRIMARY KEY, actor TEXT, id TEXT, lane TEXT, due REAL,
                event TEXT, attempts INTEGER DEFAULT 0, UNIQUE(actor,id));
        """)
        for actor in ("keeper", "ferryman"):
            tick = Envelope.create(actor, actor, LegacyRound())
            db.execute(
                "INSERT INTO agenda(actor,id,lane,due,event) VALUES(?, 'round','routine',0,?)",
                (actor, tick.model_dump_json()),
            )
        signal = Envelope.create("keeper", "keeper", LegacyRound(signal=1))
        db.execute(
            "INSERT INTO agenda(actor,id,lane,due,event) VALUES('keeper','extra','routine',0,?)",
            (signal.model_dump_json(),),
        )

    for _ in range(2):
        with closing(Society(tmp_path, Model(Echo()), 0, 20)) as society:
            state = society.profile("person")
            assert state["name"] == "归帆" and state["position"] is not None
            assert state["pack"]["energy"] == 8
            assert not HarborView(**society.snapshot()).players
            assert not society.db.execute("SELECT 1 FROM agenda WHERE lane='routine'").fetchone()
            assert society.db.execute(
                "SELECT count(*) FROM agenda WHERE lane='agent.autonomy'"
            ).fetchone() == (1,)


def test_late_assistant_response_cannot_complete_a_new_request(tmp_path):
    with closing(Society(tmp_path, Model(Echo()), 0, 20)) as society, society.db:
        society.db.execute("INSERT INTO pending(owner,actor,line_id) VALUES('p','assistant','new')")
        old = Ask(owner="p", line_id="old", action="watch")
        society.signals.receive(Envelope.create("assistant", "keeper", old))
        assert not society.db.execute("SELECT 1 FROM watches").fetchone()
        reply = Reply(owner="p", line_id="old", text="obsolete")
        society.signals.receive(Envelope.create("keeper", "assistant", reply))
        assert society.chats.waiting_for_keeper("p", "new")
        assert not society.directory.history("p", "assistant")
        fresh = Reply(owner="p", line_id="new", text="current")
        society.signals.receive(Envelope.create("keeper", "assistant", fresh))
        assert not society.chats.waiting_for_keeper("p", "new")
        assert society.directory.history("p", "assistant")[-1]["text"].endswith("current")


def test_committed_reply_cannot_be_appended_again_after_restart(tmp_path):
    reply = Envelope.create(
        "keeper", "assistant", Reply(owner="p", line_id="request", text="confirmed")
    )
    with closing(Society(tmp_path, Model(Echo()), 0, 20)) as society, society.db:
        society.db.execute(
            "INSERT INTO pending(owner,actor,line_id) VALUES('p','assistant','request')"
        )
        society.signals.receive(reply)
        first = society.directory.history("p", "assistant")
        assert len(first) == 1 and first[0]["text"].endswith("confirmed")

    # Simulate a sender repeating delivery when its transport confirmation was lost.
    with closing(Society(tmp_path, Model(Echo()), 0, 20)) as restored, restored.db:
        restored.signals.receive(reply)
        assert not restored.chats.waiting_for_keeper("p", "request")
        assert restored.directory.history("p", "assistant") == first
