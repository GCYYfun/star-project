"""Bind durable identities to transport sessions, conversations and the game world."""

import asyncio
import sqlite3
from pathlib import Path
from uuid import uuid4

from star_agent import Agenda
from star_link import RelationshipStore
from star_model import Model

from .access import INBOX, Deployment, deployment
from .accounts import Accounts
from .bindings import Peers
from .cast import (
    PIER,
    REPLAY_WINDOW,
    ROLES,
    SHIP,
    WORLD,
)
from .chats import Chats
from .inbox import migrate_notes
from .island import IslandService
from .minds import Inhabitants
from .port import Port
from .profile import Profile, ProfileOptions
from .signals import Signals
from .survey import IslandReport
from .views import Views


class Society:
    def __init__(
        self,
        folder: Path,
        model: Model,
        port: int,
        interval: float,
        *,
        peers: Path | None = None,
        ac: ProfileOptions | None = None,
    ):
        # Validate admission before opening a save or starting migration.
        access = deployment(peers)
        self.link_only = bool(ac and ac.link_only)
        self.residents = not ac or (ac.residents and not self.link_only)
        self.roles = ROLES if self.residents else {}
        self.ac: Profile | None = None
        if not self.residents and peers:
            raise ValueError("静态接入表需要完整星港部署")
        self.db = sqlite3.connect(folder / "space.sqlite")
        try:
            self._assemble(model, port, interval, access, ac)
        except BaseException:
            self.db.close()
            raise

    def _assemble(
        self,
        model: Model,
        port: int,
        interval: float,
        access: Deployment,
        options: ProfileOptions | None,
    ) -> None:
        db = self.db
        db.execute("PRAGMA journal_mode=WAL")
        self.model = model
        self.accounts = Accounts(
            db, port, ac=bool(options), residents=self.residents, link_only=self.link_only
        )
        if self.link_only:
            assert options
            self.tokens = {INBOX: uuid4().hex}
            self.ac = Profile(self, options)
            self.peers = Peers(self, access)
            return
        self.directory = RelationshipStore(db)
        self.port = Port(db, interval, self.directory, residents=self.residents)
        self.agendas = {i: Agenda(db, i, replay_window=REPLAY_WINDOW) for i in self.roles}
        self.agendas[WORLD] = self.port.agenda
        self.tokens = {actor: uuid4().hex for actor in self.agendas}
        self.tokens[INBOX] = uuid4().hex
        self.island = IslandService(self)
        self.inhabitants = Inhabitants(self)
        self.report = IslandReport(self)
        self.views = Views(self)
        self.chats = Chats(self)
        self.signals = Signals(self)
        if options:
            self.ac = Profile(self, options)
        self.peers = Peers(self, access)
        db.executescript("""
            CREATE TABLE IF NOT EXISTS duties (actor TEXT PRIMARY KEY,activity TEXT,round INTEGER);
            CREATE TABLE IF NOT EXISTS watches (owner TEXT PRIMARY KEY,after_day INTEGER);
            CREATE TABLE IF NOT EXISTS pending (owner TEXT,actor TEXT,PRIMARY KEY(owner,actor));
        """)
        if "line_id" not in {row[1] for row in db.execute("PRAGMA table_info(pending)")}:
            db.execute("ALTER TABLE pending ADD COLUMN line_id TEXT")
        with db:
            self.inhabitants.restore()
            migrate_notes(self)

    def close(self):
        self.db.close()

    def snapshot(self):
        online = {m.owner for m in self.accounts.viewers("game").values()}
        data = self.port.place.snapshot(online, SHIP, PIER, self.port.interval)
        if self.ac:
            ids = self.ac.roster.ids()
            data["players"] = [{**p, "id": ids[p["id"]]} for p in data["players"] if p["id"] in ids]
        return data

    def activity(self, actor):
        row = self.db.execute("SELECT activity FROM duties WHERE actor=?", (actor,)).fetchone()
        return row[0] if row else "在线"

    def profile(self, owner):
        return self.views.profile(owner).model_dump(mode="json")

    async def run(self, url):
        async with asyncio.TaskGroup() as group:
            for actor in self.tokens:
                group.create_task(self.peers.serve(actor, url))
                if self.peers.quic_target:
                    group.create_task(self.peers.serve_quic(actor))
