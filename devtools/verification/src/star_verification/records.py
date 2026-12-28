"""Read the project's Markdown front matter and check the design graph, without imports."""

import re
from dataclasses import dataclass
from pathlib import Path

import yaml

STATUSES = {
    "P": {"draft", "accepted", "rejected", "superseded"},
    "RFC": {"draft", "accepted", "rejected", "withdrawn"},
    "ADR": {"draft", "accepted", "superseded"},
    "AD": {"draft", "active", "retired"},
}
# Expected target type and reciprocal edge, if any.
EDGES = {
    "P": {"rfcs": ("RFC", "proposals")},
    "RFC": {"proposals": ("P", "rfcs"), "decisions": ("ADR", "rfcs")},
    "ADR": {
        "rfcs": ("RFC", "decisions"),
        "affects": ("AD", "decisions"),
        "supersedes": ("ADR", ""),
    },
    "AD": {"decisions": ("ADR", "affects"), "depends_on": ("AD", "")},
}


class SpecError(ValueError):
    """An actionable problem in a specification or a verification selection."""


@dataclass(frozen=True)
class Record:
    id: str
    title: str
    status: str
    path: Path
    body: str
    links: dict[str, tuple[str, ...]]

    @property
    def kind(self) -> str:
        return self.id.partition("-")[0]


def identifiers(value: object, label: str) -> tuple[str, ...]:
    if not isinstance(value, list) or any(not isinstance(v, str) or not v.strip() for v in value):
        raise SpecError(f"{label} 必须是非空字符串组成的列表")
    if len(set(value)) != len(value):
        raise SpecError(f"{label} 存在重复项")
    return tuple(value)


def _identity(path: Path) -> str:
    if match := re.fullmatch(r"proposals/(P-\d{4})-[\w-]+\.md", path.as_posix()):
        return match[1]
    if match := re.fullmatch(r"domains/([a-z][a-z0-9-]*)/AD\.md", path.as_posix()):
        return f"AD-{match[1].upper()}"
    if match := re.fullmatch(
        r"domains/([a-z][a-z0-9-]*)/(rfcs|adrs)/(RFC|ADR)-(\d{4})\.md", path.as_posix()
    ):
        domain, group, kind, number = match.groups()
        if group == kind.lower() + "s":
            return f"{kind}-{domain.upper()}-{number}"
    raise SpecError(f"{path} 不符合规范索引的命名约定")


def _record(specs: Path, path: Path) -> Record:
    relative = path.relative_to(specs)
    expected = _identity(relative)
    kind = expected.partition("-")[0]
    source = path.read_text(encoding="utf-8")
    if not (match := re.match(r"---\n(.*?)\n---\n(.*)", source, re.S)):
        raise SpecError(f"{relative} 缺少 YAML 元数据")
    try:
        header = yaml.safe_load(match[1])
        node = yaml.compose(match[1], Loader=yaml.SafeLoader)
    except yaml.YAMLError:
        raise SpecError(f"{relative} 元数据格式无效") from None
    if not isinstance(header, dict) or not node or len(header) != len(node.value):
        raise SpecError(f"{relative} 元数据必须为无重复键的映射")
    if set(header) != {"id", "title", "status", *EDGES[kind]} or header["id"] != expected:
        raise SpecError(f"{relative} 标识应为 {expected}，字段须符合 {kind} 模板")
    title, status = header["title"], header["status"]
    if (
        not isinstance(title, str)
        or not title.strip()
        or not isinstance(status, str)
        or status not in STATUSES[kind]
    ):
        raise SpecError(f"{relative} 标题或状态无效")
    links = {key: identifiers(header[key], f"{relative} {key}") for key in EDGES[kind]}
    return Record(expected, title, status, relative, match[2], links)


def _relations(records: dict[str, Record]) -> None:
    for doc in records.values():
        for field, peers in doc.links.items():
            kind, reverse = EDGES[doc.kind][field]
            for peer in peers:
                other = records.get(peer)
                if not other or other.kind != kind or other == doc:
                    raise SpecError(f"{doc.id}.{field} 引用无效 {peer}")
                # A superseded decision retains its *historical* scope. Active ADs
                # retain only current decisions, including partially replaced ones.
                if field == "affects" and doc.status != "accepted":
                    continue
                if reverse and doc.id not in other.links[reverse]:
                    raise SpecError(f"{doc.id}.{field} → {peer} 缺少反向 {reverse}")
                if doc.status in {"active", "accepted"}:
                    if field in {"affects", "depends_on"} and other.status != "active":
                        raise SpecError(f"{doc.id} 关联的 {peer} 未生效")
                    if (
                        field == "proposals"
                        or (doc.kind == "ADR" and field == "rfcs")
                        or (doc.kind == "AD" and field == "decisions")
                    ):
                        if other.status != "accepted":
                            raise SpecError(f"{doc.id} 的来源 {peer} 尚未采纳")
        if doc.status == "accepted" and doc.kind in {"RFC", "ADR"}:
            if any(not values for key, values in doc.links.items() if key != "supersedes"):
                raise SpecError(f"{doc.id} 缺少上游或下游记录")
        if doc.kind == "AD" and doc.status == "active" and "## 验收" not in doc.body:
            raise SpecError(f"{doc.id} 缺少验收表")

    _check_cycles(records, "supersedes")
    _check_cycles(records, "depends_on")


def _check_cycles(records: dict[str, Record], edge: str) -> None:
    done: set[str] = set()

    def visit(key: str, chain: tuple[str, ...]) -> None:
        if key in chain:
            raise SpecError(f"{edge} 存在循环 {' → '.join((*chain, key))}")
        if key in done:
            return
        for target in records[key].links.get(edge, ()):
            visit(target, (*chain, key))
        done.add(key)

    for key in records:
        visit(key, ())


def _check_index(index: str, records: dict[str, Record]) -> None:
    """Check both directions, including a stale claim next to a valid entry."""
    links = re.compile(
        r"\[((?:P-\d{4}|(?:RFC|ADR|AD|TD)-[A-Z0-9-]+))(?:\s[^\]]+)?\]\(([^)]+)\)"
        r"(?:[ \t]*·[ \t]*([a-z]+)\b)?"
    )
    listed: set[str] = set()
    for match in links.finditer(index):
        key, path, status = match.groups()
        plan = key.startswith("TD-")
        doc = records.get("AD-" + key[3:] if plan else key)
        if doc is None:
            raise SpecError(f"specs/index.md 引用了不存在的 {key}")
        target = doc.path.with_name("TD.toml") if plan else doc.path
        if path != target.as_posix() or (status and status != doc.status):
            raise SpecError(f"specs/index.md 的 {key} 应指向 {target}，状态 {doc.status}")
        if not plan and (doc.kind == "AD" or status):
            listed.add(key)
    if missing := records.keys() - listed:
        raise SpecError(f"specs/index.md 缺少路径或状态 {sorted(missing)}")


def load_records(root: Path) -> dict[str, Record]:
    specs = root / "specs"
    index = (specs / "index.md").read_text(encoding="utf-8")
    records: dict[str, Record] = {}
    for group in (
        "proposals/*.md",
        "domains/*/rfcs/*.md",
        "domains/*/adrs/*.md",
        "domains/*/AD.md",
    ):
        for path in sorted(specs.glob(group)):
            doc = _record(specs, path)
            if doc.id in records:
                raise SpecError(f"{doc.id} 在 {doc.path} 和 {records[doc.id].path} 重复")
            records[doc.id] = doc
    _check_index(index, records)
    if not any(d.status == "active" for d in records.values()):
        raise SpecError("没有生效的 AD")
    _relations(records)
    return records
