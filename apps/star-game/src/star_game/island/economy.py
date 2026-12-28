"""Rules for a single interaction. The caller commits the complete transition or none of it."""

from dataclasses import dataclass, replace

from .entities import Backpack, Change, Items, Project, Site, Verb
from .terrain import CAMP_LIMIT, FINDINGS

NAMES = {"wood": "木材", "stone": "石料", "berries": "野莓", "crystal": "晶石"}
RENEW_MS = {"wood": 16000, "stone": 20000, "berries": 12000}
PACK_LIMIT = 12


def describe(items: Items) -> str:
    return "、".join(f"{n} 份{NAMES[key]}" for key, n in items.model_dump().items() if n)


@dataclass(frozen=True)
class Work:
    pack: Backpack
    stores: Items
    project: Project | None
    ready: int

    def spend(self, items: Items) -> Backpack:
        if not self.pack.energy:
            raise ValueError("体力不足。吃些野莓或去营火旁休息吧。")
        return Backpack(energy=self.pack.energy - 1, items=items, found=self.pack.found)

    def apply(self, site: Site, verb: Verb, at: int) -> tuple["Work", Change]:
        inventory = self.pack.items
        if verb == "gather" and site.material:
            if self.ready > at:
                wait = (self.ready - at + 999) // 1000
                raise ValueError(f"{site.name}还在恢复，{wait} 秒后再来吧。")
            amount = min(2, PACK_LIMIT - inventory.amount(site.material))
            if amount <= 0:
                raise ValueError("背包里这类物资已满。可以拿去营地储存或参与共建。")
            gain = Items(**{site.material: amount})
            pack = self.spend(inventory.plus(gain))
            return replace(self, pack=pack, ready=at + RENEW_MS[site.material]), Change(
                text=f"在{site.name}采集了{describe(gain)}。"
            )
        if verb == "inspect" and site.discovery:
            if site.id in self.pack.found:
                raise ValueError("这处发现已经记录在旅记里。")
            pack = Backpack(
                energy=self.pack.energy,
                found=[*self.pack.found, site.id],
                items=inventory.plus(Items(crystal=int(site.id == "ruin"))),
            )
            return replace(self, pack=pack), Change(text=FINDINGS[site.id])
        if verb == "eat":
            if not inventory.berries:
                raise ValueError("背包里没有野莓。")
            if self.pack.energy == 8:
                raise ValueError("体力已经恢复。")
            pack = Backpack(
                energy=min(8, self.pack.energy + 4),
                found=self.pack.found,
                items=inventory.less(Items(berries=1)),
            )
            return replace(self, pack=pack), Change(text="吃了一份野莓，恢复了体力。")
        if verb == "rest" and (
            site.id == "camp" or (site.id == "shelter" and self.project and self.project.completed)
        ):
            if self.pack.energy == 8:
                raise ValueError("已经休息好了。")
            pack = Backpack(found=self.pack.found, items=inventory)
            return replace(self, pack=pack), Change(text=f"在{site.name}歇了歇，恢复了全部体力。")
        if verb == "supply" and site.id == "camp":
            share = CAMP_LIMIT.less(self.stores).portion(inventory)
            if share.empty:
                raise ValueError("营地暂时不缺你携带的物资。")
            pack = Backpack(
                energy=self.pack.energy, found=self.pack.found, items=inventory.less(share)
            )
            return replace(self, pack=pack, stores=self.stores.plus(share)), Change(
                text=f"为营地补给了{describe(share)}。", contribution=share
            )
        if self.project and verb in {"plan", "build"}:
            return self.construct(site, verb)
        raise ValueError("这里不能这样操作。")

    def construct(self, site: Site, verb: Verb) -> tuple["Work", Change]:
        project = self.project
        if not project or project.completed:
            raise ValueError("这里已经建好了。")
        if verb == "plan":
            if project.planned:
                raise ValueError("这个工程已经开始了。")
            plan = Project(site=site.id, need=project.need, planned=True)
            return replace(self, project=plan), Change(
                text=f"发起共建{site.name}，需要{describe(plan.need)}。"
            )
        if not project.planned:
            raise ValueError("先在这里发起共建吧。")
        share = project.remaining.portion(self.pack.items)
        if share.empty:
            raise ValueError(f"背包里没有合适的材料，还缺{describe(project.remaining)}。")
        pack = self.spend(self.pack.items.less(share))
        updated = Project(
            site=site.id, need=project.need, paid=project.paid.plus(share), planned=True
        )
        result = "完工了！" if updated.completed else f"还缺{describe(updated.remaining)}。"
        return replace(self, project=updated, pack=pack), Change(
            text=f"为{site.name}投入{describe(share)}，{result}",
            completed=updated.completed,
            contribution=share,
        )
