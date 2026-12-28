# Star Space 的 SDD 项目适配

仅适用于本仓库。以[项目宪章](../../AGENTS.md)、[规范索引](../../specs/index.md)和各领域的生效 AD 为准。工具行为以[验证指南](README.md)和 [AD-TESTING](../../specs/domains/testing/AD.md)为准。通用入口源文件在 [sdd-workflow](../skills/sdd-workflow/SKILL.md)，未安装 Skill 也可执行本地检查。

## 按任务选范围

- 先用 `git status --short` 核对本地变更，保留未跟踪的规格和实现。记录提交与工作区差异。审计或试验性注错用隔离副本。运行期间受检输入变化则区分各轮。
- **轻量**适合清晰的现行条款下的修复、重构或局部核查。直接引用 AD 条款、A 场景、TD 方法、具体断言和运行证据。补回归时同步需要的 TD 绑定。
- **完整**用于新增或改变预期、跨模块验证、系统审计和影响结果的设计冲突。改变预期按宪章保留用户原话与修正 → Proposal → RFC → ADR → 生效 AD。沿用[编号和模板](../../specs/index.md#模板和命名)，同步索引、双向关联和 TD。已有采纳记录可复用。审计、只讨论设计和修复现有承诺均不自动新增生效决定。即使用户要求简写，预期变更仍要维护上述记录。
- 从 `specs/domains/<domain>/AD.md` 读取 B 行为、I 不变量和 A 验收，在同目录 `TD.toml` 核对 `requirements`、`method` 和 `tests`。无编号的迁移基线引用 AD 中的实际来源。SWP 通信语义与能力提供方业务裁决分开，复查提供方、消费方和可见结果。

## 一次闭环

从仓库根目录执行。以下示例核对 [P-0041](../../specs/proposals/P-0041-sdd-workflow.md) 和 [ADR-TESTING-0002](../../specs/domains/testing/adrs/ADR-0002.md)。

```sh
uv run --frozen star-verify check
uv run --frozen python -m pytest -q tests/test_architecture.py
uv run --frozen star-verify trace ADR-TESTING-0002
uv run --frozen star-verify trace devtools/skills/tests/test_sdd_workflow.py::test_swapped_edges
uv run --frozen star-verify run P-0041
```

原决定应涉及 A7–A9，反查该测试只应命中 A8。另按[独立试用方法](../skills/evaluation.md)核实行为。查其他范围时以实际决定或条款替换选择器。`check` 只检查结构。先从已采纳的原始要求和决定正文独立列出预期集合，再比对 `trace`，留意部分替代、同一提案的多项决定和只丢失一条的关联。工具漏选时补跑确切场景，记录多选或漏选。

## 运行和复验限制

- `--dependents` 使用 AD 的 `depends_on` 展开消费方。可选宿主、上游和真实测试依赖另查。`run --workspace` 会排除需要独立原版 SDK 的场景。全量 `run` 需要 `SWP_REFERENCE_PYTHON` 指向独立原版环境。`--offline` 只限制 HTTP 联测获取依赖。
- 查看 `test-results/verification/<运行编号>/report.md` 和 `report.json`。核对 `changed_inputs`、`incomplete`、`excluded`、`additional`、实例和阶段。分别列出框架结果、独立反例、额外手工或在线证据。AUI 本地模型替身无法证明真实首字时间，另按[在线复测说明](../../aui/LIVE.md)判断适用条件和授权。
- 有失败或缺证时保留报告。`uv run --frozen star-verify run --retry <旧报告的相对路径>` 复用原范围规则。核对判据、映射、测试、夹具和环境变化。复验与全量分别报告。
