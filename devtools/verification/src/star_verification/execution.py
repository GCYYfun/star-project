"""Execute workspace tests by native identifiers. Test designs never supply commands."""

import json
import os
import re
import subprocess
import sys
from collections import defaultdict
from dataclasses import dataclass, field
from pathlib import Path
from tempfile import TemporaryDirectory

from .catalog import HTTP_CLIENTS, HTTP_TESTS, HTTP_VENDOR, Scenario, discover_tests
from .records import SpecError

STATES = ("failed", "unverified", "passed")
REASONS = ("", "assertion", "timeout", "execution", "skipped", "missing")
SDK = "packages/star-world-protocol/typescript"
BROWSER = "tests/test_browser_sdk.py"


def verdict(states: list[str]) -> str:
    """A failure is evidence even if some of the other tests did not finish."""
    return next((s for s in STATES if s in states), "unverified")


@dataclass
class Evidence:
    instances: dict[str, list[dict]] = field(default_factory=lambda: defaultdict(list))
    stages: dict[str, int | None] = field(default_factory=dict)
    incomplete: list[str] = field(default_factory=list)

    def record(self, stage: str, code: int | None, path: Path) -> None:
        self.stages[stage] = code
        try:
            rows = json.loads(path.read_text(encoding="utf-8"))
            if not isinstance(rows, list) or not all(
                isinstance(row, dict)
                and isinstance(row.get("test"), str)
                and row.get("status") in STATES
                and row.get("phase") in ("setup", "call", "teardown")
                and isinstance(row.get("line"), int)
                and row.get("reason", "") in REASONS
                for row in rows
            ):
                rows = []
        except (OSError, ValueError):
            rows = []
        # An interrupted or broken process cannot certify the tests it happened to start.
        valid = bool(rows) and (
            code == 0 or (code == 1 and any(r["status"] == "failed" for r in rows))
        )
        if not valid:
            self.incomplete.append(stage)
        for row in rows:
            status = row["status"]
            if not valid and status == "passed":
                status = "unverified"
            item = dict(status=status, phase=row["phase"], line=row["line"])
            if reason := row.get("reason"):
                item["reason"] = reason
            self.instances[row["test"]].append(item)

    def status(self, test: str) -> str:
        return verdict([row["status"] for row in self.instances.get(test, [])])

    def record_http(self, code: int | None, path: Path) -> None:
        """The SDK interpreter runs all four clients. A zero exit alone proves none of them."""
        http = Evidence()
        http.record("http", code, path)
        self.stages.update(http.stages)
        names = {f"{HTTP_VENDOR}::{name}" for name in http.instances}
        if (
            http.incomplete
            or names != HTTP_TESTS
            or any(len(rows) != 1 for rows in http.instances.values())
        ):
            self.incomplete.append("http")
        for name, rows in http.instances.items():
            test = f"{HTTP_VENDOR}::{name}"
            if test not in HTTP_TESTS:
                continue
            for row in rows:
                if len(rows) > 1 and row["status"] == "passed":
                    row.update(status="unverified", reason="execution")
                self.instances[test].append(row)

    def record_node(self, root: Path, files: set[str], code: int | None, path: Path) -> None:
        """Only literal test titles are publishable. A generated title can contain input data."""
        node = Evidence()
        node.record("node", code, path)
        self.stages.update(node.stages)
        self.incomplete.extend(node.incomplete)
        known: set[str] = set()
        for file in files:
            try:
                known.update(file + "::" + name for name in discover_tests(root / file))
            except (SpecError, OSError, UnicodeError):
                if "node" not in self.incomplete:
                    self.incomplete.append("node")
        for name, rows in node.instances.items():
            if name not in known:
                file = name.partition("::")[0]
                name = f"{file if file in files else 'node'}::line-{rows[0]['line']}"
            self.instances[name].extend(rows)


def _run(root: Path, label: str, cmd: list[str], *, cache: Path | None = None) -> int | None:
    print(f"  {label} …", flush=True)
    # Test processes use temporary data. Do not inherit service tokens, arbitrary
    # pytest selection flags or a caller's PYTHONPATH.
    allowed = (
        "PATH",
        "HOME",
        "TMPDIR",
        "TEMP",
        "TMP",
        "USERPROFILE",
        "SYSTEMROOT",
        "WINDIR",
        "LANG",
        "LC_ALL",
        "CI",
        "UV_CACHE_DIR",
        "SWP_REFERENCE_PYTHON",
        "STAR_SWP_PYTHON",
        "PLAYWRIGHT_BROWSERS_PATH",
        "STAR_BROWSER",
        "PNPM_HOME",
        "COREPACK_HOME",
    )
    env = {k: os.environ[k] for k in allowed if k in os.environ}
    if cache is not None:
        # Timestamp-based pyc reuse can silently run yesterday's assertion
        # after a same-size edit or a checkout that restored file mtimes.
        env["PYTHONPYCACHEPREFIX"] = str(cache)
    # Test fixtures use optional local ports when multiple checkouts are open.
    env.update(
        {
            k: v
            for k, v in os.environ.items()
            if re.fullmatch(r"STAR_(?:[A-Z]+_)?TEST_PORT", k) and v.isdecimal()
        }
    )
    try:
        result = subprocess.run(
            cmd,
            cwd=root,
            env=env,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
    except OSError:
        return None
    return result.returncode


def execute(
    root: Path, cases: list[Scenario], *, all_tests: bool, excluded: list[Scenario], offline: bool
) -> Evidence:
    selected = {test for case in cases for test in case.tests}
    omit = {test for case in excluded for test in case.tests} - selected
    python = sorted(t for t in selected - HTTP_TESTS if ".py::" in t)
    node = {t.partition("::")[0] for t in selected if ".test.mjs::" in t}
    if all_tests:
        for folder in ("tests/web", SDK + "/tests"):
            node.update(p.relative_to(root).as_posix() for p in (root / folder).glob("*.test.mjs"))
    evidence = Evidence()
    build = True
    if node or any(t.startswith(BROWSER + "::") for t in python):
        cmd = (
            ["pnpm", "build"]
            if any(t.startswith("tests/web/") for t in node)
            else ["pnpm", "--filter", "@star/swp", "build"]
        )
        code = _run(root, "build", cmd)
        evidence.stages["build"] = code
        build = code == 0
        if not build:
            evidence.incomplete.append("build")
    with TemporaryDirectory(prefix="star-verify-") as temp:
        cache = Path(temp) / "pycache"
        if python or all_tests:
            path = Path(temp) / "pytest.json"
            opts = (
                ["--star-omit=" + t for t in sorted(omit) if ".py::" in t] if all_tests else python
            )
            if not build:
                opts.append("--deselect=" + BROWSER)
            cmd = [
                sys.executable,
                "-m",
                "pytest",
                "-q",
                "-W",
                "error",
                "--tb=no",
                "--show-capture=no",
                "-p",
                "star_verification.pytest_plugin",
                "--star-evidence",
                str(path),
                *opts,
            ]
            evidence.record("pytest", _run(root, "pytest", cmd, cache=cache), path)
        if node and build:
            path = Path(temp) / "node.json"
            reporter = Path(__file__).with_name("reporter.mjs")
            cmd = [
                "node",
                "--test",
                "--test-concurrency=1",
                f"--test-reporter={reporter}",
                f"--test-reporter-destination={path}",
                *sorted(node),
            ]
            evidence.record_node(root, node, _run(root, "node", cmd, cache=cache), path)
        if HTTP_TESTS.intersection(selected):
            path = Path(temp) / "http.json"
            cmd = [sys.executable, "-I", HTTP_CLIENTS, "--star-evidence", str(path)]
            if offline:
                cmd.append("--offline")
            evidence.record_http(_run(root, "http", cmd), path)
    return evidence
