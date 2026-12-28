"""One missing link must be visible even when every test file still exists."""

from pathlib import Path

import pytest
from star_verification.catalog import load
from star_verification.records import SpecError
from star_verification.reports import snapshot


def edit(path: Path, old: str, new: str) -> None:
    text = path.read_text()
    assert old in text
    path.write_text(text.replace(old, new))


def test_round_trip_and_read_only_checks(project):
    before = snapshot(project)
    catalog = load(project)
    for scope in (
        "meter",
        "P-0001",
        "P-0001/R1",
        "RFC-METER-0001",
        "ADR-METER-0001",
        "AD-METER/B1",
        "AD-METER/I1",
        "TD-METER",
        "tests/test_meter.py::test_duplicate",
    ):
        assert catalog.select(scope) == catalog.select("AD-METER/A1")
    with pytest.raises(SpecError, match="没有匹配"):
        catalog.select("AD-METER/A4")
    assert snapshot(project) == before


@pytest.mark.parametrize(
    ("path", "old", "new", "error"),
    [
        ("AD.md", "decisions: [ADR-METER-0001]", "decisions: []", "反向"),
        ("AD.md", "title: 计数", "title: 计数\ntitle: 错误", "重复键"),
        ("AD.md", "depends_on: []", "depends_on: [AD-MISSING]", "AD-MISSING"),
        ("AD.md", "id: AD-METER", "id: AD-OTHER", "AD-METER"),
        ("adrs/ADR-0001.md", "supersedes: []", "supersedes: [ADR-METER-0001]", "引用无效"),
        ("rfcs/RFC-0001.md", "proposals: [P-0001]", "proposals: []", "反向"),
        ("../../index.md", "· accepted", "· draft", "index.md"),
        (
            "../../index.md",
            "[AD-METER]",
            "[AD-METER](domains/meter/AD.md) · retired\n[AD-METER]",
            "状态",
        ),
        (
            "../../index.md",
            "[AD-METER]",
            "[AD-GHOST](domains/meter/AD.md) · active\n[AD-METER]",
            "AD-GHOST",
        ),
        (
            "../../index.md",
            "[TD-METER]",
            "[TD-METER](domains/meter/AD.md) · [TD-METER]",
            "TD-METER",
        ),
    ],
)
def test_invalid_records(project, path, old, new, error):
    edit(project / "specs/domains/meter" / path, old, new)
    with pytest.raises(SpecError, match=error):
        load(project)


def test_draft_does_not_approve_behavior(project):
    edit(project / "specs/domains/meter/adrs/ADR-0001.md", "status: accepted", "status: draft")
    edit(project / "specs/index.md", "ADR-0001.md) · accepted", "ADR-0001.md) · draft")
    with pytest.raises(SpecError, match="尚未采纳"):
        load(project)


def test_partial_supersession_preserves_the_original_scope(project):
    meter = project / "specs/domains/meter"
    newer = meter / "adrs/ADR-0002.md"
    newer.write_text((meter / "adrs/ADR-0001.md").read_text().replace("0001\n", "0002\n", 1))
    edit(newer, "supersedes: []", "supersedes: [ADR-METER-0001]")
    for name in ("rfcs/RFC-0001.md", "AD.md"):
        edit(meter / name, "[ADR-METER-0001]", "[ADR-METER-0001, ADR-METER-0002]")
    index = project / "specs/index.md"
    index.write_text(
        index.read_text() + "[ADR-METER-0002](domains/meter/adrs/ADR-0002.md) · accepted\n"
    )
    catalog = load(project)
    assert len(catalog.paths["P-0001/R1"]) == 2
    edit(meter / "adrs/ADR-0001.md", "supersedes: []", "supersedes: [ADR-METER-0002]")
    with pytest.raises(SpecError, match="supersedes 存在循环"):
        load(project)


def test_dangling_plan_and_consumer_selection(project):
    specs = project / "specs"
    source = specs / "domains/meter"
    display = specs / "domains/display"
    display.mkdir()
    (display / "TD.toml").write_text(
        (source / "TD.toml").read_text().replace("METER", "DISPLAY").replace('["P-0001/R1"]', "[]")
    )
    with pytest.raises(SpecError, match="缺少同领域 AD"):
        load(project)
    (display / "AD.md").write_text(
        (source / "AD.md")
        .read_text()
        .replace("[ADR-METER-0001]", "[]")
        .replace("METER", "DISPLAY")
        .replace("depends_on: []", "depends_on: [AD-METER]")
    )
    index = specs / "index.md"
    index.write_text(
        index.read_text()
        + "[AD-DISPLAY](domains/display/AD.md) · [TD-DISPLAY](domains/display/TD.toml)\n"
    )
    catalog = load(project)
    assert catalog.select("ADR-METER-0001") == catalog.select("meter")
    assert len(catalog.select("meter", dependents=True)) == 2
    assert catalog.select("display", dependents=True) == catalog.select("display")
    edit(source / "AD.md", "depends_on: []", "depends_on: [AD-DISPLAY]")
    with pytest.raises(SpecError, match="depends_on 存在循环"):
        load(project)


@pytest.mark.parametrize(
    ("path", "old", "new", "error"),
    [
        ("TD.toml", "[A1]", "[A2]", "不对应"),
        ("TD.toml", "P-0001/R1", "P-0001/R2", "无法通过采纳记录"),
        ("TD.toml", '["P-0001/R1"]', "[]", "未绑定"),
        ("TD.toml", "test_duplicate", "test_renamed", "找不到用例"),
        ("TD.toml", "tests/test_meter.py", "../tests/test_meter.py", "路径"),
        ("TD.toml", "method =", "shell =", "字段无效"),
        ("TD.toml", "AD-METER", "AD-OTHER", "应声明"),
        ("AD.md", "| B1、I1 |", "| B2、I1 |", "未定义条款"),
        ("AD.md", "| B1、I1 |", "| B1 |", "无验收场景"),
        ("AD.md", "| B1、I1 |", "| B1、I1、I1 |", "重复引用"),
        ("AD.md", "## 验收", "## 验收\n## 验收", "必须有且仅有一个"),
        ("AD.md", "| A1 |", "| 新条件 |", "验收行"),
        ("AD.md", "总数为 1", " ", "判据"),
    ],
)
def test_broken_scenario(project, path, old, new, error):
    edit(project / "specs/domains/meter" / path, old, new)
    with pytest.raises(SpecError, match=error):
        load(project)
