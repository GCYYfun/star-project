"""Write a distinct run record. Historical results only select work, never certify it."""

import hashlib
import json
import re
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path
from uuid import uuid4

from .catalog import HTTP_INPUTS, HTTP_TESTS, Catalog, Scenario
from .execution import Evidence, verdict
from .records import SpecError

SCHEMA = "star-verification/1"
LABELS = {"passed": "通过", "failed": "失败", "unverified": "未验证"}
IGNORED = {"__pycache__", "node_modules", "dist", "build", "coverage", "test-results"}
INPUTS = {
    ".py",
    ".toml",
    ".json",
    ".svelte",
    ".ts",
    ".js",
    ".mjs",
    ".html",
    ".svg",
    ".css",
    ".proto",
    ".md",
    ".txt",
    ".yaml",
    ".yml",
    ".lock",
}


def _digest(value: object) -> str:
    return hashlib.sha256(
        json.dumps(value, sort_keys=True, ensure_ascii=False).encode()
    ).hexdigest()


def snapshot(root: Path) -> dict[str, str]:
    """Public project inputs only. Never walk local saves, virtualenvs or secret files."""
    paths = [
        root / file
        for file in (
            "AGENTS.md",
            "README.md",
            ".python-version",
            ".github/workflows/check.yml",
            "conftest.py",
            "pytest.ini",
            "pyproject.toml",
            "uv.lock",
            "package.json",
            "pnpm-lock.yaml",
            "pnpm-workspace.yaml",
        )
    ]
    for part in (
        "specs",
        "apps",
        "aui",
        "packages",
        "benchmarks",
        "devtools",
        "examples",
        "tests",
        "docs",
    ):
        for folder, dirs, names in (root / part).walk():
            dirs[:] = [d for d in dirs if d not in IGNORED and not d.startswith(".")]
            paths.extend(
                folder / name
                for name in names
                if not name.startswith(".") and Path(name).suffix in INPUTS
            )
    return {
        file.relative_to(root).as_posix(): hashlib.sha256(file.read_bytes()).hexdigest()
        for file in paths
        if not file.is_symlink() and file.is_file()
    }


def retry(path: Path, catalog: Catalog) -> dict:
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
        if doc["schema"] != SCHEMA or doc["status"] not in ("unverified", "failed"):
            raise SpecError("需要当前格式且包含未通过结果的报告")
        if not (
            isinstance(doc["scenarios"], dict)
            and doc["scenarios"]
            and isinstance(doc["additional"], dict)
            and all(state in LABELS for state in doc["additional"].values())
            and isinstance(doc["all_tests"], bool)
            and isinstance(doc["excluded"], list)
            and all(isinstance(key, str) for key in doc["excluded"])
            and re.fullmatch(r"\d{8}T\d{6}Z-[0-9a-f]{8}", doc["run"])
            and isinstance(doc["incomplete"], list)
        ):
            raise SpecError("原报告缺少执行范围或运行标识")
        if not all(
            isinstance(row, dict)
            and row.get("status") in LABELS
            and isinstance(row.get("digests"), dict)
            and all(
                re.fullmatch(r"[0-9a-f]{64}", row["digests"][key])
                for key in ("design", "mapping", "tests")
            )
            for row in doc["scenarios"].values()
        ):
            raise SpecError("原场景记录不完整")
        missing = (doc["scenarios"].keys() | set(doc["excluded"])) - catalog.scenarios.keys()
        if missing:
            raise SpecError(f"原场景已不存在，请先核对变更 {sorted(missing)}")
        if set(doc["excluded"]).intersection(doc["scenarios"]):
            raise SpecError("原场景范围冲突")
        return doc
    except (KeyError, OSError, TypeError, json.JSONDecodeError, UnicodeError):
        raise SpecError("无法读取原验证报告") from None


def _summary(
    catalog: Catalog,
    case: Scenario,
    evidence: Evidence,
    inputs: dict[str, str],
    changed: list[str],
    old: dict,
) -> dict:
    checks = {test: evidence.status(test) for test in case.tests}
    states = list(checks.values())
    if changed:
        states.append("unverified")
    ad = catalog.records[case.design]
    test_inputs = {test: inputs.get(test.partition("::")[0]) for test in case.tests}
    if HTTP_TESTS.intersection(case.tests):
        test_inputs.update({name: inputs.get(name) for name in HTTP_INPUTS})
    digests = {
        "design": inputs["specs/" + ad.path.as_posix()],
        "mapping": _digest((case.method, case.requirements, case.reference, case.tests)),
        "tests": _digest(test_inputs),
    }
    result = {
        "status": verdict(states),
        "clauses": case.clauses,
        "requirements": case.requirements,
        "condition": case.condition,
        "expected": case.expected,
        "method": case.method,
        "reference": case.reference,
        "checks": checks,
        "digests": digests,
    }
    if old:
        result["previous"] = old["status"]
        result["changed"] = [k for k in digests if digests[k] != old["digests"].get(k)]
    return result


def evaluate(
    catalog: Catalog,
    cases: list[Scenario],
    excluded: list[Scenario],
    evidence: Evidence,
    before: dict[str, str],
    after: dict[str, str],
    previous: dict | None = None,
    *,
    all_tests: bool = False,
) -> dict:
    changed = sorted(p for p in before.keys() | after.keys() if before.get(p) != after.get(p))
    prior = previous["scenarios"] if previous else {}
    rows = {
        case.id: _summary(catalog, case, evidence, before, changed, prior.get(case.id, {}))
        for case in cases
    }
    mapped = {test for case in cases for test in case.tests}
    extra = {test: evidence.status(test) for test in evidence.instances if test not in mapped}
    if previous:
        # A renamed or removed regression is not evidence that the original
        # failure went away. A newly bound check is already covered above.
        for test, state in previous["additional"].items():
            if state != "passed" and test not in mapped:
                extra.setdefault(test, "unverified")
    states = [r["status"] for r in rows.values()] + list(extra.values())
    if evidence.incomplete or not cases:
        states.append("unverified")
    return {
        "schema": SCHEMA,
        "run": datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ") + "-" + uuid4().hex[:8],
        "parent": previous["run"] if previous else None,
        "all_tests": all_tests,
        "status": verdict(states),
        "source": _digest(before),
        "changed_inputs": changed,
        "excluded": [c.id for c in excluded],
        "stages": evidence.stages,
        "incomplete": evidence.incomplete,
        "scenarios": rows,
        "additional": extra,
        "instances": dict(evidence.instances),
    }


def counts(report: dict) -> str:
    statuses = Counter(row["status"] for row in report["scenarios"].values())
    return " · ".join(f"{label} {statuses[key]}" for key, label in LABELS.items())


def _detail(report: dict, test: str) -> str:
    """Pinpoint an instance without revealing its parameters or exception message."""
    rows = report["instances"].get(test, [])
    if not rows:
        return "无实例记录"
    failures = Counter(
        (r["phase"], r["line"], r.get("reason")) for r in rows if r["status"] != "passed"
    )
    labels = {
        "assertion": "断言",
        "timeout": "超时",
        "execution": "执行错误",
        "skipped": "跳过或预期失败",
        "missing": "缺少阶段",
    }
    return "、".join(
        f"{phase} 第 {line} 行 {labels.get(reason, '未完成')} × {count}"
        for (phase, line, reason), count in failures.items()
    )


def markdown(report: dict) -> str:
    lines = [
        "# Star Space 行为验收",
        "",
        f"**{LABELS[report['status']]}**　{counts(report)} · 排除 {len(report['excluded'])}",
        "",
        f"运行 `{report['run']}` · 输入摘要 `{report['source']}`",
    ]
    if report["parent"]:
        lines.extend(
            [
                "",
                f"复验 [{report['parent']}](../{report['parent']}/report.md)。设计、映射或测试文件有变更时须重新核对原风险。",
            ]
        )
    if report["excluded"]:
        lines.extend(["", "本次显式排除 " + "、".join(report["excluded"]) + "。"])
    if report["changed_inputs"]:
        lines.extend(
            [
                "",
                "运行中输入发生变化，请在稳定版本重新验证。",
                "",
                *["- `" + p + "`" for p in report["changed_inputs"]],
            ]
        )
    if report["incomplete"]:
        lines.extend(["", "缺少完整的进程结果　" + "、".join(report["incomplete"])])
    lines.extend(["", "| 验收 | 结论 | 用例数 | 原判据 |", "|---|---|---:|---|"])
    for key, row in report["scenarios"].items():
        domain = key.split("/")[0][3:].lower()
        location = f"../../../specs/domains/{domain}"
        expected = re.sub(r"\]\((?![\w+.-]+:|/)", "](" + location + "/", row["expected"])
        status = LABELS[row["status"]]
        if "previous" in row:
            status = LABELS[row["previous"]] + " → " + status
            if row["changed"]:
                status += "（变化 " + ", ".join(row["changed"]) + "）"
        lines.append(
            f"| [{key}]({location}/AD.md#验收) | {status} | [{len(row['checks'])}]({location}/TD.toml) | {expected} |"
        )
    lines.extend(["", "## 执行范围", ""])
    totals = Counter(r["status"] for rows in report["instances"].values() for r in rows)
    lines.append("原生实例去重统计　" + " · ".join(f"{v} {totals[k]}" for k, v in LABELS.items()))
    lines.append("")
    lines.append(
        "阶段退出码　" + " · ".join(f"{label} {code}" for label, code in report["stages"].items())
    )
    if "http" in report["stages"]:
        lines.extend(["", "### 官方 HTTP 客户端", ""])
        for test in sorted(HTTP_TESTS):
            rows = report["instances"].get(test, [])
            state = verdict([item["status"] for item in rows])
            lines.append(f"- {LABELS[state]}　`{test}`")
    for key, row in report["scenarios"].items():
        if row["status"] == "passed":
            continue
        lines.extend(["", f"### {key}", "", row["condition"], "", row["method"], ""])
        for test, status in row["checks"].items():
            if status != "passed":
                lines.append(f"- {LABELS[status]}　`{test}`　{_detail(report, test)}")
    for test, state in report["additional"].items():
        if state != "passed":
            lines.extend(["", f"额外回归 {LABELS[state]}　`{test}`　{_detail(report, test)}"])
    if report["status"] != "passed":
        lines.extend(
            [
                "",
                "先核对用户要求与条款，再检查测试前提和断言。保留原证据，按[纠偏流程](../../../devtools/verification/README.md)处理。",
                "",
                f"`uv run --frozen star-verify run --retry test-results/verification/{report['run']}/report.json`",
            ]
        )
    return "\n".join(lines) + "\n"


def save(root: Path, report: dict) -> Path:
    folder = root / "test-results" / "verification" / report["run"]
    folder.mkdir(parents=True, exist_ok=False)
    path = folder / "report.json"
    path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (folder / "report.md").write_text(markdown(report), encoding="utf-8")
    return path
