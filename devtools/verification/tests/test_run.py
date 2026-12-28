"""Exercise the actual CLI, native collection and report comparison in a temporary project."""

import json
import os
import subprocess
import sys
from pathlib import Path

import pytest
from star_verification.catalog import load
from star_verification.execution import Evidence
from star_verification.records import SpecError
from star_verification.reports import evaluate, retry, snapshot


def cli(project: Path, *args: str, code: int) -> tuple[Path, dict]:
    target = project / "test-results/verification"
    paths = set(target.glob("*/report.json"))
    result = subprocess.run(
        [sys.executable, "-m", "star_verification", "run", *args],
        cwd=project,
        capture_output=True,
        text=True,
        timeout=30,
    )
    assert result.returncode == code, (result.stdout, result.stderr)
    (path,) = set(target.glob("*/report.json")) - paths
    assert path.with_suffix(".md").is_file()
    return path, json.loads(path.read_text())


def test_http_requires_each_client_even_with_zero_exit(project):
    clients = ["chat", "responses", "messages", "gemini"]
    tests = [f"tests/interop/vendors.py::{name}" for name in clients]
    plan = project / "specs/domains/meter/TD.toml"
    plan.write_text(
        plan.read_text().replace('["tests/test_meter.py::test_duplicate"]', json.dumps(tests))
    )
    folder = project / "tests/interop"
    folder.mkdir()
    (folder / "vendors.py").write_text("".join(f"def {name}(): pass\n" for name in clients))
    dependencies = folder / "vendors.txt"
    dependencies.touch()
    (folder / "http_gateway.py").write_text(
        "import sys, shutil\n"
        "shutil.copyfile('actual.json', sys.argv[sys.argv.index('--star-evidence') + 1])\n"
    )
    actual = project / "actual.json"
    rows = [
        dict(test=name, status="passed", phase="call", line=i) for i, name in enumerate(clients, 1)
    ]
    actual.write_text(json.dumps(rows[:-1]))
    path, missing = cli(project, "tests/interop/http_gateway.py", code=3)
    assert missing["stages"] == {"http": 0}
    assert missing["incomplete"] == ["http"]
    checks = missing["scenarios"]["AD-METER/A1"]["checks"]
    assert checks == dict(zip(tests, ["passed"] * 3 + ["unverified"], strict=True))
    assert "未验证　`tests/interop/vendors.py::gemini`" in path.with_suffix(".md").read_text()

    actual.write_text(json.dumps(rows))
    dependencies.write_text("sample==2\n")
    _, rerun = cli(project, "--retry", str(path), code=0)
    assert rerun["scenarios"]["AD-METER/A1"]["changed"] == ["tests"]
    assert set(rerun["instances"]) == set(tests)


def test_http_ignores_private_labels_and_keeps_real_failures(tmp_path):
    path = tmp_path / "http.json"
    rows = [
        dict(test=name, phase="call", status="passed", line=1)
        for name in ["chat", "responses", "messages", "gemini", "gemini", "private payload"]
    ]
    rows[0].update(status="failed", reason="assertion", line=23)
    path.write_text(json.dumps(rows))
    evidence = Evidence()
    evidence.record_http(1, path)
    assert evidence.incomplete == ["http"]
    assert evidence.status("tests/interop/vendors.py::chat") == "failed"
    assert evidence.status("tests/interop/vendors.py::gemini") == "unverified"
    assert "private payload" not in json.dumps(evidence.instances)


def test_real_failure_then_correction(project):
    implementation = project / "apps/meter.py"
    implementation.write_text("def count(values):\n    return len(values)\n")
    test = project / "tests/test_meter.py"
    original = test.read_bytes()
    path, first = cli(project, "P-0001/R1", code=1)
    saved = path.read_bytes()
    assert first["scenarios"]["AD-METER/A1"]["status"] == "failed"
    rows = first["instances"]["tests/test_meter.py::test_duplicate"]
    assert len(rows) == 2
    assert all(row["reason"] == "assertion" and row["line"] == 6 for row in rows)
    assert b"sensitive-example" not in saved
    assert "sensitive-example" not in path.with_suffix(".md").read_text()
    implementation.write_text("def count(values):\n    return len(set(values))\n")
    other, second = cli(project, "--retry", str(path), code=0)
    assert path != other and first["run"] == second["parent"] and second["status"] == "passed"
    assert first["source"] != second["source"]
    assert second["scenarios"]["AD-METER/A1"]["changed"] == []
    assert test.read_bytes() == original and path.read_bytes() == saved


def test_changed_expectation_or_test_is_visible(project):
    test = project / "tests/test_meter.py"
    test.write_text(test.read_text().replace("== 1", "== 2"))
    original = test.stat()
    path, _ = cli(project, code=1)
    test.write_text(test.read_text().replace("== 2", "== 1"))
    # A timestamp cache may still contain the old, same-size assertion.
    os.utime(test, ns=(original.st_atime_ns, original.st_mtime_ns))
    assert test.stat().st_size == original.st_size
    ad = project / "specs/domains/meter/AD.md"
    ad.write_text(ad.read_text().replace("总数为 1", "仍为 1"))
    _, report = cli(project, "--retry", str(path), code=0)
    assert set(report["scenarios"]["AD-METER/A1"]["changed"]) == {"design", "tests"}
    td = ad.with_name("TD.toml")
    td.write_text(td.read_text().replace("读取总数", "再读取总数"))
    _, revised = cli(project, "--retry", str(path), code=0)
    assert set(revised["scenarios"]["AD-METER/A1"]["changed"]) == {"design", "mapping", "tests"}


def test_retry_rejects_missing_or_malformed_evidence(project):
    catalog = load(project)
    source = snapshot(project)
    report = evaluate(catalog, catalog.select("meter"), [], Evidence(), source, source)
    path = project / "bad.json"
    for field in ("additional", "all_tests", "excluded", "run"):
        path.write_text(json.dumps({k: v for k, v in report.items() if k != field}))
        with pytest.raises(SpecError):
            retry(path, catalog)
    report["scenarios"]["AD-METER/A99"] = report["scenarios"].pop("AD-METER/A1")
    path.write_text(json.dumps(report))
    with pytest.raises(SpecError, match="原场景已不存在"):
        retry(path, catalog)


def test_partial_deselection_never_certifies_the_entire_case(project):
    (project / "pytest.ini").write_text("[pytest]\naddopts = -k 'not sensitive'\n")
    path, report = cli(project, "meter", code=3)
    assert report["scenarios"]["AD-METER/A1"]["status"] == "unverified"
    assert len(report["instances"]["tests/test_meter.py::test_duplicate"]) == 2
    assert "sensitive-example" not in path.read_text()


@pytest.mark.parametrize("phase", ["setup", "teardown"])
def test_fixture_errors_are_localized(project, phase):
    test = project / "tests/test_meter.py"
    body = "    yield\n" if phase == "teardown" else ""
    test.write_text(
        test.read_text()
        + "\n@pytest.fixture(autouse=True)\ndef guard():\n"
        + body
        + '    raise RuntimeError("private details")\n'
    )
    path, report = cli(project, "meter", code=1)
    rows = report["instances"]["tests/test_meter.py::test_duplicate"]
    assert all(row["status"] == "failed" and row["phase"] == phase for row in rows)
    summary = path.with_suffix(".md").read_text()
    assert phase in summary and "private details" not in summary
    assert "private details" not in path.read_text()


def test_node_dynamic_titles_are_not_evidence_labels(project):
    test = project / "tests/web/example.test.mjs"
    test.parent.mkdir()
    test.write_text("test('public', () => {});\n")
    file = "tests/web/example.test.mjs"
    path = project / "node.json"
    path.write_text(
        json.dumps(
            [
                dict(test=f"{file}::{title}", status="passed", phase="call", line=index)
                for index, title in enumerate(["public", "sensitive-example"], 1)
            ]
        )
    )
    evidence = Evidence()
    evidence.record_node(project, {file}, 0, path)
    assert set(evidence.instances) == {file + "::public", file + "::line-2"}


def test_single_task_failure_uses_inner_assertion(project):
    test = project / "tests/test_meter.py"
    test.write_text(
        "import asyncio\n"
        "async def operate():\n"
        "    async with asyncio.TaskGroup():\n"
        "        assert False, 'private details'\n"
        "def test_duplicate():\n"
        "    asyncio.run(operate())\n"
    )
    path, report = cli(project, code=1)
    (row,) = report["instances"]["tests/test_meter.py::test_duplicate"]
    assert row["reason"] == "assertion" and row["line"] == 4
    assert "private details" not in path.read_text()


def test_node_reporter_extracts_only_failure_coordinates(project):
    reporter = Path(__file__).parents[1] / "src/star_verification/reporter.mjs"
    test = project / "example.test.mjs"
    test.write_text(
        "import { test } from 'node:test';\n"
        "import assert from 'node:assert/strict';\n"
        "test('first', () => {\n"
        "  assert.equal(1, 2, 'private details');\n"
        "});\n"
        "test('second', () => {\n"
        "  const issue = new Error('private details');\n"
        "  issue.name='TimeoutError'; throw issue;\n"
        "});\n"
        "test('third', {skip:true}, () => {});\n"
    )
    result = subprocess.run(
        ["node", "--test", f"--test-reporter={reporter}", test.name],
        cwd=project,
        capture_output=True,
        text=True,
        timeout=30,
    )
    assert result.returncode == 1 and "private details" not in result.stdout
    assert [(e["line"], e["reason"]) for e in json.loads(result.stdout)] == [
        (4, "assertion"),
        (7, "timeout"),
        (10, "skipped"),
    ]


def test_node_nested_skips_are_not_parent_passes(project):
    reporter = Path(__file__).parents[1] / "src/star_verification/reporter.mjs"
    test = project / "nested.test.mjs"
    test.write_text(
        "import { test } from 'node:test';\n"
        "test('first', async t => {\n"
        "  await t.test('private input', {skip: true}, () => {});\n"
        "  await t.test('ok', () => {});\n"
        "});\n"
        "test('second', async t => {\n"
        "  await t.test('group', async u => {\n"
        "    await u.test('private input', {todo: true}, () => {});\n"
        "  });\n"
        "});\n"
        "test('third', async t => { await t.test('ok', () => {}); });\n"
    )
    result = subprocess.run(
        ["node", "--test", f"--test-reporter={reporter}", test.name],
        cwd=project,
        capture_output=True,
        text=True,
        timeout=30,
    )
    assert result.returncode == 0 and "private input" not in result.stdout
    assert [(e["line"], e["status"]) for e in json.loads(result.stdout)] == [
        (3, "unverified"),
        (8, "unverified"),
        (11, "passed"),
    ]


def test_shared_case_runs_once_and_exclusion_is_explicit(project):
    ad = project / "specs/domains/meter/AD.md"
    ad.write_text(
        ad.read_text() + "| A2 | I1 | 原编号 | 仍为 1 |\n| A3 | B1 | 独立进程 | 仍为 1 |\n"
    )
    td = ad.with_name("TD.toml")
    plan = td.read_text().split("[A1]")[1]
    td.write_text(td.read_text() + "[A2]" + plan + "[A3]" + plan + 'requires = "reference"\n')
    _, report = cli(project, "P-0001", "--workspace", code=0)
    assert report["excluded"] == ["AD-METER/A3"]
    assert list(report["scenarios"]) == ["AD-METER/A1", "AD-METER/A2"]
    assert len(report["instances"]["tests/test_meter.py::test_duplicate"]) == 2


@pytest.mark.parametrize(
    ("body", "code", "state"),
    [
        ('pytest.skip("no reference")', 3, "unverified"),
        ('pytest.xfail("pending")', 3, "unverified"),
        ("assert False", 1, "failed"),
    ],
)
def test_no_false_green(project, body, code, state):
    test = project / "tests/test_meter.py"
    test.write_text(test.read_text() + f'    if value != "x":\n        {body}\n')
    _, report = cli(project, "meter", code=code)
    assert report["scenarios"]["AD-METER/A1"]["status"] == state
    assert [r["status"] for r in report["instances"]["tests/test_meter.py::test_duplicate"]] == [
        "passed",
        state,
    ]


def test_unmapped_failure_is_not_lost(project):
    test = project / "tests/test_extra.py"
    test.write_text("def test_regression():\n    assert False\n")
    path, report = cli(project, code=1)
    assert report["additional"] == {"tests/test_extra.py::test_regression": "failed"}
    assert report["scenarios"]["AD-METER/A1"]["status"] == "passed"
    test.write_text("def test_replacement():\n    assert True\n")
    _, incomplete = cli(project, "--retry", str(path), code=3)
    assert incomplete["additional"]["tests/test_extra.py::test_regression"] == "unverified"
    test.write_text("def test_regression():\n    assert True\n")
    _, again = cli(project, "--retry", str(path), code=0)
    assert again["additional"] == {"tests/test_extra.py::test_regression": "passed"}


def test_reference_exclusion_uses_exact_test_names(project):
    tests = project / "tests/test_meter.py"
    tests.write_text(
        tests.read_text() + "\ndef test_reference():\n    pytest.skip('standalone')\n"
        "\ndef test_reference_local():\n    assert False\n"
    )
    ad = project / "specs/domains/meter/AD.md"
    ad.write_text(ad.read_text() + "| A2 | I1 | 独立实现 | 仍为 1 |\n")
    td = ad.with_name("TD.toml")
    td.write_text(
        td.read_text() + '\n[A2]\nmethod = "对照原版"\nrequires = "reference"\n'
        'tests = ["tests/test_meter.py::test_reference"]\n'
    )
    _, report = cli(project, "--workspace", code=1)
    assert report["excluded"] == ["AD-METER/A2"]
    assert report["additional"] == {"tests/test_meter.py::test_reference_local": "failed"}


def test_missing_interrupted_and_stale_evidence(project):
    catalog = load(project)
    before = snapshot(project)
    cases = catalog.select("meter")
    evidence = Evidence()
    assert evaluate(catalog, cases, [], evidence, before, before)["status"] == "unverified"
    path = project / "evidence.json"
    path.write_text(
        json.dumps([dict(test=cases[0].tests[0], status="passed", phase="call", line=1)])
    )
    evidence.record("pytest", 2, path)
    assert evaluate(catalog, cases, [], evidence, before, before)["status"] == "unverified"
    good = Evidence()
    good.record("pytest", 0, path)
    assert evaluate(catalog, cases, [], good, before, before)["status"] == "passed"
    (project / "apps/meter.py").write_text("raise RuntimeError()\n")
    report = evaluate(catalog, cases, [], good, before, snapshot(project))
    assert report["status"] == "unverified" and report["changed_inputs"] == ["apps/meter.py"]
    before = snapshot(project)
    # A changed browser fixture or root pytest configuration can change what was tested.
    for name in ("apps/example.svg", "pytest.ini", "conftest.py"):
        (project / name).write_text("")
    report = evaluate(catalog, cases, [], good, before, snapshot(project))
    assert report["status"] == "unverified"
    assert report["changed_inputs"] == ["apps/example.svg", "conftest.py", "pytest.ini"]
