"""A resident's promise belongs to a specific relationship. Scene updates carry no owner list."""

import sqlite3
from dataclasses import dataclass

from pydantic import Field
from star_game import SITES, Change, Island, Use, describe, now_ms
from star_link import RelationshipStore
from star_world_protocol import Payload

from .accounts import Accounts


class Cooperate(Payload):
    kind = "resident.help.v1"
    site: str = Field(min_length=1, max_length=64)


@dataclass(frozen=True, slots=True)
class Offer:
    id: str
    lead: str
    site: str


class Expeditions:
    def __init__(
        self,
        db: sqlite3.Connection,
        directory: RelationshipStore,
        accounts: Accounts,
        world: Island,
    ):
        self.db = db
        self.directory = directory
        self.accounts = accounts
        self.world = world
        db.execute("""CREATE TABLE IF NOT EXISTS partnerships (
            owner TEXT, actor TEXT, site TEXT, at INTEGER, helped INTEGER DEFAULT 0,
            PRIMARY KEY(owner,actor,site)
        )""")

        db.execute("""CREATE TABLE IF NOT EXISTS teams (
            site TEXT, lead TEXT, helper TEXT, PRIMARY KEY(site,helper)
        )""")

        db.execute("""CREATE TABLE IF NOT EXISTS offers (
            id TEXT PRIMARY KEY, site TEXT NOT NULL, lead TEXT NOT NULL, helper TEXT NOT NULL,
            at INTEGER NOT NULL, accepted INTEGER, UNIQUE(site,lead,helper)
        )""")

    def coordinate(self, lead: str, helper: str, site: str, key: str):
        if not self.db.execute(
            "SELECT 1 FROM partnerships WHERE actor=? AND site=?", (lead, site)
        ).fetchone():
            raise ValueError("这项约定已失效。")
        if not self.pending_call(lead, site):
            raise ValueError("已经邀请过同伴。")
        self.db.execute(
            "INSERT INTO offers(id,site,lead,helper,at) VALUES(?,?,?,?,?)",
            (key, site, lead, helper, now_ms()),
        )

    def invitation(self, helper: str) -> Offer | None:
        row = self.db.execute(
            "SELECT id,lead,site FROM offers WHERE helper=? AND accepted IS NULL ORDER BY at,id LIMIT 1",
            (helper,),
        ).fetchone()
        return Offer(*row) if row else None

    def answer(self, lead: str, helper: str, offer: str, accept: bool):
        row = self.db.execute(
            """UPDATE offers SET accepted=? WHERE id=? AND lead=? AND helper=?
               AND accepted IS NULL RETURNING site""",
            (int(accept), offer, lead, helper),
        ).fetchone()
        if row is None:
            raise ValueError("这次邀请已结束。")
        if accept:
            self.db.execute("INSERT INTO teams VALUES(?,?,?)", (row[0], lead, helper))

    def pending_call(self, actor: str, site: str) -> bool:
        return bool(
            self.db.execute(
                "SELECT 1 FROM partnerships WHERE actor=? AND site=? "
                "AND NOT EXISTS(SELECT 1 FROM teams WHERE site=?) "
                "AND NOT EXISTS(SELECT 1 FROM offers WHERE site=?)",
                (actor, site, site, site),
            ).fetchone()
        )

    def invite(self, owner: str, actor: str, site: str) -> str:
        rel = self.directory.relation(owner, actor)
        if not (rel.met and rel.linked):
            return "先结识这位同伴并添加到 Star Link，才能在离开后收到进展。"
        if site not in SITES or not SITES[site].blueprint:
            return "没有这项工程。"
        project = self.world.project(site)
        if project.completed:
            return "这里已经建好了。"
        if not project.planned:
            return "请先到指定地块发起共建。"
        if not self.db.execute(
            "INSERT OR IGNORE INTO partnerships(owner,actor,site,at) VALUES (?,?,?,?)",
            (owner, actor, site, now_ms()),
        ).rowcount:
            return "已经约好一起建造了。"
        self.world.pause(actor, now_ms(), 0)
        text = f"一起建{SITES[site].name}吧。还差{describe(project.remaining)}，我去找合适的材料，有进展就告诉你。"
        self.directory.remember(owner, actor, "共建约定", text)
        return ""

    def forget(self, owner: str, actor: str):
        self.db.execute("DELETE FROM partnerships WHERE owner=? AND actor=?", (owner, actor))
        self.db.execute(
            "DELETE FROM teams WHERE NOT EXISTS (SELECT 1 FROM partnerships "
            "WHERE actor=teams.lead AND site=teams.site)"
        )
        self.db.execute(
            "DELETE FROM offers WHERE NOT EXISTS (SELECT 1 FROM partnerships "
            "WHERE actor=offers.lead AND site=offers.site)"
        )
        self.db.execute(
            "DELETE FROM memories WHERE owner=? AND contact=? AND fact=?",
            (owner, actor, "共建约定"),
        )

    def assignments(self, actor: str) -> list[str]:
        return [
            key
            for (key,) in self.db.execute(
                "SELECT site FROM (SELECT site,at FROM partnerships WHERE actor=? UNION ALL "
                "SELECT site,9223372036854775807 FROM teams WHERE helper=?) GROUP BY site ORDER BY min(at)",
                (actor, actor),
            )
        ]

    def progress(self, participant: str, action: Use, change: Change):
        if action.verb != "build":
            return
        key = action.site
        name = SITES[key].name
        for owner, actor, helped in self.db.execute(
            "SELECT owner,actor,helped FROM partnerships WHERE site=?", (key,)
        ).fetchall():
            if not self.directory.relation(owner, actor).linked:
                continue
            text = ""
            if actor == participant:
                text = "我刚" + change.text
                self.db.execute(
                    "UPDATE partnerships SET helped=1 WHERE actor=? AND site=?", (actor, key)
                )
            elif change.completed:
                text = f"我刚看到{name}建好了！"
            if change.completed:
                if key == "bridge":
                    text += "可以过桥去北岸找潮汐遗迹了。"
                elif key == "shelter":
                    text += "下次累了来小屋歇脚吧。"
                else:
                    text += "今晚，北岸的灯也亮起来了。"
                self.directory.remember(owner, actor, "共建约定", f"我们约好参与的{name}已经完工。")
            elif text:
                self.directory.remember(owner, actor, "共建约定", text)
            if text and (not helped or change.completed):
                self.directory.append(owner, actor, text, "system")
                self.accounts.notify(owner)
        if change.completed:
            self.db.execute("DELETE FROM partnerships WHERE site=?", (key,))
            self.db.execute("DELETE FROM teams WHERE site=?", (key,))
            self.db.execute("DELETE FROM offers WHERE site=?", (key,))
