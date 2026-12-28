"""Black-box checks for the portable package and this repository's integration."""

import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

import pytest
import yaml
from star_verification.catalog import load

ROOT = Path(__file__).resolve().parents[3]
SKILL = ROOT / "devtools/skills/sdd-workflow"


def invoke(
    folder: Path,
    expected: dict | str,
    actual: dict | str,
    evidence: dict | str | None = None,
    *,
    code: int = 0,
    skill: Path = SKILL,
) -> dict:
    # Isolated interpreter, no site packages or implicit project import path.
    args = [sys.executable, "-I", "-S", str(skill / "scripts/reconcile.py")]
    files = {"expected.json": expected, "actual.json": actual}
    if evidence is not None:
        files["results.json"] = evidence
    originals = {}
    for name, value in files.items():
        data = value if isinstance(value, str) else json.dumps(value, ensure_ascii=False)
        originals[name] = data.encode()
        (folder / name).write_bytes(originals[name])
        if name == "results.json":
            args.append("--results")
        args.append(name)

    result = subprocess.run(args, cwd=folder, capture_output=True, text=True, timeout=15)
    assert result.returncode == code, (result.stdout, result.stderr)
    assert {name: (folder / name).read_bytes() for name in files} == originals
    if code == 2:
        assert result.stderr and not result.stdout
        return {}
    return json.loads(result.stdout)


def test_standalone_package(tmp_path: Path) -> None:
    moved = shutil.copytree(SKILL, tmp_path / "独立 安装" / SKILL.name)
    project = tmp_path / "no config"
    project.mkdir()
    entry = moved / "SKILL.md"
    metadata = yaml.safe_load(entry.read_text().split("---", 2)[1])
    ui = yaml.safe_load((moved / "agents/openai.yaml").read_text())
    assert metadata["name"] == moved.name and metadata["description"].strip()
    assert "$" + moved.name in ui["interface"]["default_prompt"]

    # The entire documented workflow, including tools, must resolve inside the copy.
    pending = [entry]
    reached = set()
    while pending:
        path = pending.pop()
        if path in reached:
            continue
        reached.add(path)
        if path.suffix == ".md":
            for link in re.findall(r"\]\(([^)]+)\)", path.read_text()):
                target = (path.parent / link.split("#")[0]).resolve()
                assert target.is_relative_to(moved) and target.is_file(), link
                pending.append(target)
    assert moved / "scripts/reconcile.py" in reached
    assert set(moved.glob("references/*.md")) <= reached
    scope = {"契约 4": ["suite/feed#α", "断网后重试"]}
    result = invoke(project, scope, scope, skill=moved)
    assert result == {"missing": {}, "extra": {}, "empty": [], "evidence": None}
    assert sorted(p.name for p in project.iterdir()) == ["actual.json", "expected.json"]


def test_project_scope(tmp_path: Path) -> None:
    catalog = load(ROOT)
    # Expected from the decision and requirement definitions, independently of TD.
    expected = {
        "ADR-TESTING-0002": ["AD-TESTING/A7", "AD-TESTING/A8", "AD-TESTING/A9"],
        "P-0041/R1": ["AD-TESTING/A7"],
        "P-0041/R2": ["AD-TESTING/A7", "AD-TESTING/A8"],
        "P-0041/R3": ["AD-TESTING/A8", "AD-TESTING/A9"],
        "devtools/skills/tests/test_sdd_workflow.py::test_swapped_edges": ["AD-TESTING/A8"],
    }
    actual = {source: [case.id for case in catalog.select(source)] for source in expected}
    report = invoke(tmp_path, expected, actual)
    assert not report["missing"] and not report["extra"]


def test_swapped_edges(tmp_path: Path) -> None:
    expected = {"dispatch": ["cap", "repeat"], "refund": ["cancel", "repeat"]}
    actual = {"dispatch": ["cancel", "repeat"], "refund": ["cap", "repeat"]}
    report = invoke(tmp_path, expected, actual, code=1)
    assert report["missing"] == {"dispatch": ["cap"], "refund": ["cancel"]}
    assert report["extra"] == {"dispatch": ["cancel"], "refund": ["cap"]}
    assert report["evidence"] is None
    report = invoke(tmp_path, {"open": [], "close": ["refund"]}, {"open": []}, code=1)
    assert report["empty"] == ["open"]
    assert report["missing"] == {"close": ["refund"]}


def test_evidence_states(tmp_path: Path) -> None:
    scope = {"send": ["try/0", "try/1"], "sync": ["try/0", "real", "manual"]}
    first = {"try/0": "passed", "try/1": "failed", "manual": "unverified", "fake": "passed"}
    report = invoke(tmp_path, scope, scope, first, code=1)
    assert report["evidence"] == {
        "passed": ["try/0"],
        "failed": ["try/1"],
        "unverified": ["manual", "real"],
        "outside": {"fake": "passed"},
    }
    original = (tmp_path / "results.json").read_bytes()
    retry = tmp_path / "retry"
    retry.mkdir()
    passed = dict.fromkeys(["try/0", "try/1", "manual", "real"], "passed")
    new = invoke(retry, scope, scope, passed)
    assert new["evidence"]["passed"] == sorted(passed)
    assert (tmp_path / "results.json").read_bytes() == original
    outside = invoke(retry, scope, scope, {**passed, "old": "failed"}, code=1)
    assert outside["evidence"]["outside"] == {"old": "failed"}
    assert invoke(retry, scope, {}, passed, code=1)["missing"]["send"] == ["try/0", "try/1"]


@pytest.mark.parametrize(
    ("expected", "actual", "results"),
    [
        ({}, {}, None),
        ({"q": []}, {"q": ["case", "case"]}, None),
        ({"q": ["x"]}, '{"q":[],"q":["x"]}', None),
        ({"q": ["x"]}, {"q": ["x"]}, '{"x":"failed","x":"passed"}'),
        ({"q": ["x"]}, {"q": ["x"]}, {"x": "maybe"}),
        ({"q": ["x"]}, {"q": "x"}, None),
        ({"q": ["x"]}, {"q": [" "]}, None),
        ({"q": ["x"]}, {"q": ["x"]}, "not JSON"),
    ],
)
def test_invalid_inputs(tmp_path: Path, expected: dict, actual: dict | str, results) -> None:
    invoke(tmp_path, expected, actual, results, code=2)
