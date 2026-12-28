"""The island map is defined once. Coordinates refer to the centre of each object."""

from .entities import Items, Point, Site


def landmark(key: str, name: str, x: float, z: float, radius: float, **properties) -> Site:
    return Site(id=key, name=name, point=Point(x=x, z=z), radius=radius, **properties)


SITES = {
    s.id: s
    for s in (
        landmark("camp", "潮生营火", 0, 3, 0.9),
        landmark("pine", "海风松", -6, 6, 0.8, material="wood"),
        landmark("cedar", "西湾杉", -13, 2, 0.85, material="wood"),
        landmark("quarry", "花岗岩", 6, 2, 1.1, material="stone"),
        landmark("rocks", "东崖石", 14, -2, 1.25, material="stone"),
        landmark("berries", "野莓丛", 5, 8, 0.8, material="berries"),
        landmark("grove", "山莓丛", -5, -7, 0.75, material="berries"),
        landmark("tower", "白帆灯塔", -10, -4, 2.05, discovery=True),
        landmark("mill", "旧风车", 9, -7, 1.95, discovery=True),
        landmark("marker", "潮位碑", -17, -1, 0.8, discovery=True),
        landmark("bridge", "北湾栈桥", 0, -12, 0.5, blueprint=Items(wood=4, stone=2)),
        landmark("shelter", "海岸小屋", 11, 6, 1.95, blueprint=Items(wood=4, stone=4)),
        landmark("ruin", "潮汐遗迹", 0, -24, 1.7, north=True, discovery=True),
        landmark(
            "beacon", "星光台", 4, -23, 1.1, north=True, blueprint=Items(wood=2, stone=2, crystal=1)
        ),
    )
}

FINDINGS = {
    "tower": "在灯塔外墙找到一幅航图。北湾栈桥的尽头，有一座刻着星象的石门。",
    "mill": "在风车下读到旧木牌。海岸小屋建好后，过路人就能在那里歇脚。",
    "marker": "在潮位碑底下找到褪色的字迹。涨潮时，星光会在北岸遗迹凝成晶石。",
    "ruin": "解读了遗迹的潮汐刻纹，拾到一枚可以点亮星光台的晶石。",
}

TREES = tuple(
    Point(x=x, z=z)
    for x, z in (
        (-18.7, 3),
        (-18.5, 4.5),
        (-16.3, 6.9),
        (-15, 8),
        (-14.5, 9.2),
        (-12, 9.4),
        (-11.4, 10.8),
        (-9.4, 10),
        (-7.7, 12.2),
        (-6.5, 12.9),
        (-15.7, -6.5),
        (-13.4, -9.4),
        (-14.8, -8.1),
        (-7.5, -11.7),
        (-5.5, -12.1),
        (4, -13),
        (5.8, -12.6),
        (7.8, -12),
        (14, -8.5),
        (15.5, -7.5),
        (16.1, -6.4),
        (17.6, -4.7),
        (18.7, -3),
        (19.5, 1.8),
        (18, 3.1),
        (17.7, 5.2),
        (15, 8.3),
        (12.5, 9.6),
        (10.2, 10.7),
        (8, 12.4),
        (6.5, 13),
        (-3.8, -27),
        (2.3, -28.7),
        (-5.45, -24),
        (-5.1, -21.7),
    )
)

# Collision circles include clearance for the traveller's feet.
BARRIERS = (
    *(
        (site.point.x, site.point.z, (site.radius + 0.16) ** 2)
        for site in SITES.values()
        if site.id != "bridge"
    ),
    *((p.x, p.z, 0.44**2) for p in TREES),
    *((x, z, 0.57**2) for x, z in ((2.4, 12.8), (-2.6, 13.4), (-2.15, 12.7))),
    (-3.25, 12.1, 0.26**2),
    (3.25, 12.1, 0.26**2),
)

SPAWN = Point(x=0, z=7.5)
CAMP_LIMIT = Items(wood=8, stone=8, berries=6)


def on_land(x: float, z: float, bridge: bool) -> bool:
    if (x / 22) ** 2 + (z / 15) ** 2 <= 1 or (abs(x) <= 1.65 and 12 <= z <= 20):
        return True
    return bridge and (
        (abs(x) <= 1.25 and -20 <= z <= -12) or (x / 7) ** 2 + ((z + 24) / 6) ** 2 <= 1
    )


def walkable(x: float, z: float, bridge: bool) -> bool:
    if not on_land(x, z, bridge):
        return False
    return all((x - u) ** 2 + (z - v) ** 2 >= radius2 for u, v, radius2 in BARRIERS)
