"""Facts available to one resident. No world handles, accounts or network access."""

from dataclasses import dataclass
from functools import cached_property

from star_game import CAMP_LIMIT, Actor, Items, Point, Project, Reading, Site, describe

from .cast import ROLES
from .duties import Duties

REST = "恢复体力"
SAIL = "引导航船"
EXPLORE = "调查岛屿"
SHARE = "补充营地"
WORK = "履行共建约定"
SOCIAL = "协商分工"
ROAM = "巡视海岸"
TOUR = "结伴探险"
PROPOSE = "改善岛上生活"


@dataclass(frozen=True)
class Situation:
    view: Reading
    duties: Duties

    @cached_property
    def actor(self) -> Actor:
        return next(a for a in self.view.scene.actors if a.id == self.view.self_id)

    @cached_property
    def sites(self) -> dict[str, Site]:
        return {s.id: s for s in self.view.scene.sites}

    @cached_property
    def here(self) -> Point:
        return self.actor.route.position(self.view.scene.now)

    @cached_property
    def nearest(self) -> Site:
        return min(self.sites.values(), key=lambda site: self.here.distance(site.point))

    @cached_property
    def missing(self) -> Items:
        return CAMP_LIMIT.less(self.view.scene.stores)

    @property
    def moving(self) -> bool:
        return self.actor.route.end > self.view.scene.now

    @property
    def busy(self) -> bool:
        return self.moving or self.view.pause_until > self.view.scene.now

    @cached_property
    def project(self) -> Project | None:
        key = self.duties.assignment
        return self.view.scene.projects.get(key) if key else None

    @property
    def unfinished(self) -> bool:
        return self.project is not None and not self.project.completed

    def accessible(self, site: Site) -> bool:
        return not site.north or self.view.scene.projects["bridge"].completed

    @property
    def patrol_pressure(self) -> float:
        # Dwell at a post for at least 30 seconds before voluntarily moving on.
        # Duties and invitations may still interrupt the visit.
        dwell = self.view.scene.now - max(self.actor.route.end, self.actor.until)
        return min(1.0, max(0.0, (dwell - 30_000) / 45_000))

    def needs(self) -> dict[str, float]:
        tasks = self.duties
        return {
            REST: (8 - self.view.pack.energy) / 8,
            SAIL: float(not self.view.lit),
            EXPLORE: 0.75,
            SHARE: float(not self.missing.empty),
            WORK: float(self.unfinished or tasks.initiative.opening is not None),
            PROPOSE: float(bool(tasks.initiative.permit)),
            SOCIAL: float(tasks.can_call or tasks.invitation is not None),
            ROAM: self.patrol_pressure,
            TOUR: float(tasks.outing is not None),
        }

    def summary(self) -> str:
        """Only world facts and role names belong in the model's description."""
        assignment = self.duties
        pack = self.view.pack
        facts = [
            f"星港第{self.view.day}个航次，灯塔{'亮' if self.view.lit else '暗'}。",
            f"体力 {pack.energy}/8，携带{describe(pack.items) or '空背包'}。",
            f"营地还需要{describe(self.missing) or '无补给'}。",
            f"最近的地点是{self.nearest.name}。",
        ]
        if self.project and self.unfinished:
            site = self.sites[self.project.site]
            facts.append(f"答应参与{site.name}，还差{describe(self.project.remaining)}。")
        if opening := assignment.initiative.opening:
            facts.append(f"旅人已同意我的提议，需要亲自到{self.sites[opening.site].name}开工。")
        elif assignment.initiative.permit:
            facts.append("有旅人允许我提出一次共建邀请。只有在我愿意参与时才提议。")
        if invitation := assignment.invitation:
            facts.append(
                f"{ROLES[invitation.lead].name}邀请我参与{self.sites[invitation.site].name}。"
            )
        if assignment.outing:
            trip = assignment.outing.journey
            if trip.stage == "invited":
                facts.append("旅人想邀请我一起探险，可以选个感兴趣的地点，或婉拒。")
            elif trip.site:
                facts.append(f"已约好在{self.sites[trip.site].name}会合。")
        if self.busy:
            facts.append("正在赶路或等候交谈。")
        return "".join(facts)
