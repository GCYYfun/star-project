"""Join requirements, normative acceptance rows and executable test designs."""

import ast
import re
import tomllib
from dataclasses import dataclass
from pathlib import Path

from .records import Record, SpecError, identifiers, load_records

HTTP_CLIENTS = "tests/interop/http_gateway.py"
HTTP_VENDOR = "tests/interop/vendors.py"
HTTP_INPUTS = (HTTP_CLIENTS, HTTP_VENDOR, "tests/interop/vendors.txt")
HTTP_TESTS = {f"{HTTP_VENDOR}::{name}" for name in ("chat", "responses", "messages", "gemini")}


@dataclass(frozen=True)
class Scenario:
    id: str
    clauses: tuple[str, ...]
    condition: str
    expected: str
    method: str
    tests: tuple[str, ...]
    requirements: tuple[str, ...]
    reference: bool

    @property
    def design(self) -> str:
        return self.id.partition("/")[0]


@dataclass(frozen=True)
class Catalog:
    root: Path
    records: dict[str, Record]
    scenarios: dict[str, Scenario]
    # Requirement → ordered design chain(s), ending with the accepting AD.
    paths: dict[str, list[tuple[str, ...]]]

    def select(self, scope: str, *, dependents: bool = False) -> list[Scenario]:
        """Select direct evidence first, then optionally the consumers of those ADs."""
        if not scope:
            return list(self.scenarios.values())
        key = scope.upper()
        if f"AD-{key}" in self.records:
            key = f"AD-{key}"
        if key.startswith("TD-"):
            key = "AD-" + key[3:]
        selected = []
        for case in self.scenarios.values():
            if (
                key in (case.id, case.design)
                or key in case.requirements
                or key in (case.design + "/" + c for c in case.clauses)
                or scope in case.tests
                or (scope == HTTP_CLIENTS and HTTP_TESTS.intersection(case.tests))
                or any(
                    key in path
                    for req in case.requirements
                    for path in self.paths[req]
                    if path[-1] == case.design
                )
            ):
                selected.append(case)
        if not selected:
            raise SpecError(f"没有匹配的生效场景 {scope}")
        if dependents:
            affected = {case.design for case in selected}
            while consumers := {
                record.id
                for record in self.records.values()
                if record.status == "active"
                and record.id not in affected
                and affected.intersection(record.links["depends_on"])
            }:
                affected.update(consumers)
            return [case for case in self.scenarios.values() if case.design in affected]
        return selected


def requirement_text(doc: Record) -> dict[str, str]:
    """An R may have both a requirement row and a separate acceptance example."""
    result = {}
    for line in doc.body.splitlines():
        if match := re.fullmatch(r"\|\s*(R[1-9]\d*)\s*\|(.+)\|\s*", line):
            parts = [part.strip() for part in match[2].split("|")]
            if not all(parts):
                raise SpecError(f"{doc.id}/{match[1]} 要求描述不完整")
            result.setdefault(match[1], " → ".join(parts))
    return result


def _paths(records: dict[str, Record]) -> dict[str, list[tuple[str, ...]]]:
    result = {}
    for doc in records.values():
        if doc.kind != "P" or doc.status != "accepted":
            continue
        chains = [
            (doc.id, rfc, adr, ad)
            for rfc in doc.links["rfcs"]
            if records[rfc].status == "accepted"
            for adr in records[rfc].links["decisions"]
            if records[adr].status == "accepted"
            for ad in records[adr].links["affects"]
        ]
        if not chains:
            continue
        reqs = requirement_text(doc)
        if not reqs:
            raise SpecError(f"{doc.id} 缺少要求编号")
        for req in reqs:
            result[f"{doc.id}/{req}"] = chains
    return result


def _rows(doc: Record) -> dict[str, tuple[tuple[str, ...], str, str]]:
    # Ignore examples and diagram contents when locating normative clauses.
    text = re.sub(r"^```.*?^```[ \t]*$", "", doc.body, flags=re.M | re.S)
    sections = re.split(r"^## 验收[ \t]*$", text, flags=re.M)
    if len(sections) != 2:
        raise SpecError(f"{doc.id} 必须有且仅有一个验收章节")
    body, table = sections
    behaviors = re.findall(r"^### (B[1-9]\d*)\s+\S", body, re.M)
    invariants = re.findall(r"^- (?:\*\*)?(I[1-9]\d*)(?:\*\*)?\s+\S", body, re.M)
    clauses = set(behaviors + invariants)
    if not behaviors or not invariants or len(clauses) != len(behaviors) + len(invariants):
        raise SpecError(f"{doc.id} 行为或不变量编号缺失或重复")
    covered = set()
    rows = {}
    for line in table.partition("\n## ")[0].splitlines():
        if not line.lstrip().startswith("|") or re.match(r"^\s*\|\s*(场景|:?-+)", line):
            continue
        fields = [value.strip() for value in line.strip().strip("|").split("|")]
        label = fields[0]
        if (
            not re.fullmatch(r"A[1-9]\d*", label)
            or len(fields) not in (4, 5)
            or not all(fields)
            or label in rows
        ):
            raise SpecError(f"{doc.id}/{label} 验收行重复或缺少条件、触发、判据")
        refs = tuple(re.split(r"\s*[、,，]\s*", fields[1]))
        if len(set(refs)) != len(refs):
            raise SpecError(f"{doc.id}/{label} 重复引用同一条款")
        unknown = set(refs) - clauses
        if unknown:
            raise SpecError(f"{doc.id}/{label} 未定义条款 {sorted(unknown)}")
        covered.update(refs)
        rows[label] = (refs, " → ".join(fields[2:-1]), fields[-1])
    if missing := clauses - covered:
        raise SpecError(f"{doc.id} 无验收场景的条款 {sorted(missing)}")
    return rows


def discover_tests(path: Path) -> set[str]:
    source = path.read_text(encoding="utf-8")
    if path.suffix == ".py":
        try:
            tree = ast.parse(source)
        except SyntaxError as exc:
            raise SpecError(f"{path.name}:{exc.lineno} 测试源码无法解析") from None
        names = [
            n.name
            for n in tree.body
            if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef))
            and (n.name.startswith("test_") or path.name == "vendors.py")
        ]
    else:
        # The workspace uses literal titles in top-level node:test calls.
        names = [m[2] for m in re.finditer(r"""^test\(\s*(['"])([^\n]*?)\1\s*,""", source, re.M)]
    if len(names) != len(set(names)):
        raise SpecError(f"{path.name} 测试名重复")
    return set(names)


def _binding(root: Path, test: str, cache: dict[Path, set[str]]) -> None:
    file, sep, name = test.partition("::")
    path = root / file
    native = re.fullmatch(
        r"(?:(?:apps|packages|devtools)/[\w-]+/(?:typescript/)?|benchmarks/)?"
        r"tests/(?:web/)?(?:test_\w+\.py|[\w-]+\.test\.mjs)",
        file,
    )
    if (
        not sep
        or not name
        or (not native and test not in HTTP_TESTS)
        or not path.resolve().is_relative_to(root)
        or not path.is_file()
    ):
        raise SpecError(f"测试路径或选择器无效 {test}")
    if test in HTTP_TESTS:
        for dependency in HTTP_INPUTS:
            source = root / dependency
            if not source.is_file() or not source.resolve().is_relative_to(root):
                raise SpecError(f"HTTP 客户端验收依赖无效 {dependency}")
    if path not in cache:
        cache[path] = discover_tests(path)
    if name not in cache[path]:
        raise SpecError(f"找不到用例 {test}")


def _design(doc: Record, root: Path, index: str) -> dict:
    path = doc.path.with_name("TD.toml")
    code = "TD-" + doc.id[3:]
    if f"[{code}]({path.as_posix()})" not in index or "[测试设计](TD.toml)" not in doc.body:
        raise SpecError(f"{doc.id} 或索引缺少 {code} 链接")
    try:
        plan = tomllib.loads((root / "specs" / path).read_text(encoding="utf-8"))
    except (OSError, tomllib.TOMLDecodeError) as exc:
        raise SpecError(f"{path} 缺失或 TOML 无效 ({type(exc).__name__})") from None
    if plan.pop("id", None) != code or plan.pop("verifies", None) != doc.id:
        raise SpecError(f"{path} 应声明 {code} 验证 {doc.id}")
    return plan


def load(root: Path) -> Catalog:
    root = root.resolve()
    records = load_records(root)
    paths = _paths(records)
    index = (root / "specs/index.md").read_text(encoding="utf-8")
    cases: dict[str, Scenario] = {}
    tests: dict[Path, set[str]] = {}
    design_paths = {
        record.path.with_name("TD.toml") for record in records.values() if record.kind == "AD"
    }
    for plan_path in (root / "specs/domains").glob("*/TD.toml"):
        if (relative := plan_path.relative_to(root / "specs")) not in design_paths:
            raise SpecError(f"{relative} 缺少同领域 AD")
    for doc in records.values():
        if doc.status != "active":
            continue
        plan = _design(doc, root, index)
        rows = _rows(doc)
        if missing := set(rows) ^ set(plan):
            raise SpecError(f"{doc.id} 验收表与 TD 不对应 {sorted(missing)}")
        for label, (clauses, condition, expected) in rows.items():
            key = f"{doc.id}/{label}"
            item = plan[label]
            if not isinstance(item, dict) or item.keys() - {
                "method",
                "tests",
                "requirements",
                "requires",
            }:
                raise SpecError(f"{key} TD 字段无效")
            method = item.get("method")
            selectors = identifiers(item.get("tests"), key + ".tests")
            requirements = identifiers(item.get("requirements", []), key + ".requirements")
            if (
                not selectors
                or not isinstance(method, str)
                or not method.strip()
                or item.get("requires") not in (None, "reference")
            ):
                raise SpecError(f"{key} 缺少用例、方法或前提不受支持")
            for req in requirements:
                if not any(path[-1] == doc.id for path in paths.get(req, [])):
                    raise SpecError(f"{key} 无法通过采纳记录追溯 {req}")
            for test in selectors:
                try:
                    _binding(root, test, tests)
                except SpecError as exc:
                    raise SpecError(f"{key} {exc}") from exc
            cases[key] = Scenario(
                key,
                clauses,
                condition,
                expected,
                method,
                selectors,
                requirements,
                item.get("requires") == "reference",
            )
    if unbound := set(paths) - {req for case in cases.values() for req in case.requirements}:
        raise SpecError(f"已采纳要求未绑定验收场景 {sorted(unbound)}")
    return Catalog(root, records, cases, paths)
