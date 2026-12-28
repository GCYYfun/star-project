"""A standalone working copy for negative tests. Never edit the real specifications."""

from pathlib import Path

import pytest


@pytest.fixture
def project(tmp_path: Path) -> Path:
    files = {
        "specs/index.md": """
[P-0001 合计](proposals/P-0001-meter.md) · accepted
[RFC-METER-0001](domains/meter/rfcs/RFC-0001.md) · accepted
[ADR-METER-0001](domains/meter/adrs/ADR-0001.md) · accepted
[AD-METER](domains/meter/AD.md) · [TD-METER](domains/meter/TD.toml)
""",
        "specs/proposals/P-0001-meter.md": """---
id: P-0001
title: 合计
status: accepted
rfcs: [RFC-METER-0001]
---
| R1 | 重复提交只计一次 |
""",
        "specs/domains/meter/rfcs/RFC-0001.md": """---
id: RFC-METER-0001
title: 保存已见编号
status: accepted
proposals: [P-0001]
decisions: [ADR-METER-0001]
---
""",
        "specs/domains/meter/adrs/ADR-0001.md": """---
id: ADR-METER-0001
title: 按编号去重
status: accepted
rfcs: [RFC-METER-0001]
affects: [AD-METER]
supersedes: []
---
""",
        "specs/domains/meter/AD.md": """---
id: AD-METER
title: 计数
status: active
decisions: [ADR-METER-0001]
depends_on: []
---
[测试设计](TD.toml)
### B1 只统计不同编号
- **I1** 重复不增加总数
## 验收
| 场景 | 条款 | 条件与触发 | 结果 |
| --- | --- | --- | --- |
| A1 | B1、I1 | 同一编号投两次 | 总数为 1 |
""",
        "specs/domains/meter/TD.toml": """id = "TD-METER"
verifies = "AD-METER"
[A1]
method = "重复提交后读取总数"
requirements = ["P-0001/R1"]
tests = ["tests/test_meter.py::test_duplicate"]
""",
        "apps/meter.py": "def count(values):\n    return len(set(values))",
        "tests/test_meter.py": """import pytest
from apps.meter import count

@pytest.mark.parametrize("value", ["x", "sensitive-example"])
def test_duplicate(value):
    assert count([value, value]) == 1
""",
    }
    for location, data in files.items():
        target = tmp_path / location
        target.parent.mkdir(exist_ok=True, parents=True)
        target.write_text(data.strip() + "\n", encoding="utf-8")
    return tmp_path
