# Star Verification

从一个用户结果出发，找到依据、执行测试并重验有争议的部分。工具只写本地运行记录。判断依据见[规范索引](../../specs/index.md)、[验证设计](../../specs/domains/testing/AD.md)和[项目宪章](../../AGENTS.md)。

## 一次迭代

在[仓库根目录](../../README.md#本机启动)安装锁定的依赖。涉及网页时需有 Playwright Chromium。以下以「两名玩家离岛，仍各自联系原居民」为例。

```sh
uv sync --locked
pnpm install --frozen-lockfile
pnpm --dir aui install --frozen-lockfile
pnpm exec playwright install chromium
uv run --frozen star-verify check
uv run --frozen star-verify trace AD-LINK/A2
uv run --frozen star-verify run AD-LINK/A2
```

1. 先读 [AD-LINK](../../specs/domains/link/AD.md#验收) A2 的给定条件和判据。再看 [TD-LINK](../../specs/domains/link/TD.toml) 所选测试能否分辨用户、联系人和历史串线。`check` 只核对结构和静态入口。
2. 打开命令打印的 `report.md`。若失败，先用原生测试定位。例如 `uv run --frozen python -m pytest -q tests/test_residents.py`。保留原报告，按下表处理。
3. 使用输出中的 `uv run --frozen star-verify run --retry test-results/verification/<运行编号>/report.json`。新报告关联旧记录。判据、测试设计或测试文件改变时先核对原风险是否仍被覆盖。
4. 根据影响复跑上下游。一次针对单个失败的复验不能代替其余场景或全量回归。

| 核实结果 | 下一步 | 关闭条件 |
| --- | --- | --- |
| 原始意图与生效设计一致，实际行为违反判据 | 保留能稳定复现的最小反例，修正实现 | 原反例、同一判据和相关回归通过 |
| 测试误述判据 | 引用条款说明误判，补正反对照，修复测试 | 能证明错误实现仍会被拦截 |
| 设计遗漏、冲突或意图不清 | 记录相关原话和影响，回到 Proposal、RFC 和 ADR，采纳后再更新 AD 和 TD | 新旧行为和兼容边界可区分 |
| 跳过、未收集、中断、执行中输入变更 | 核对前提、环境、端口和工作副本，重新取证 | 所需实例都在同一轮有效执行 |

## 选择验证范围

`trace` 和 `run` 共用选择器。选中多条验收时共享测试只运行一次。`--dependents` 展开命中领域和所有直接、间接消费方的全部场景，依据为 AD 的 `depends_on`。

| 目标 | 在 `uv run --frozen star-verify` 后追加 |
| --- | --- |
| 从用户要求查看来源和判据 | `trace P-0007/R2` |
| 从具体测试反查 | `trace tests/test_residents.py::test_two_visitors_leave_revoke_and_restart` |
| 查看一项决定涉及的场景 | `trace ADR-PROTOCOL-0007` |
| 验证领域、行为或不变量 | `run model`、`run AD-MODEL/B3`、`run AD-MEMORY/I3` |
| 核对四种官方 HTTP 客户端接口 | `run AD-GATEWAY/A5 --offline`，本机需已缓存[指定版本](../../tests/interop/vendors.txt) |
| 预览底层变更影响 | `trace AD-MODEL/A4 --dependents` |
| 验证 CI 的行为范围 | `run --workspace` |
| 全量，包含原版 SWP | `run`，配置 `SWP_REFERENCE_PYTHON` 指向另一个已安装原版 SDK 的解释器 |

工作区模式仅排除 TD 显式声明 `requires = "reference"` 的场景。默认全量若未提供原版实现，对应场景将显示未验证。`--offline` 只限制[第三方 HTTP 客户端](../../tests/interop/http_gateway.py)使用本机 uv 缓存。测试使用临时数据、本机 TCP 或 UDP 端口及受控模型，无需生产密钥。

选择用例以完整 Python 测试函数或 Node 文件为执行单位。Node 同文件中的其他结果单列。未指定选择器时运行全部 pytest、SDK 和网页测试，未绑定的普通回归也会影响总结果。网页测试前会构建项目。代码风格、类型检查与发行包安装由 [CI](../../.github/workflows/check.yml) 单独验证。

## 报告与退出码

| 退出码 | 含义 |
| --- | --- |
| 0 | 静态检查或查询成功。对 `run` 表示本次所选范围均已通过 |
| 1 | 有明确的失败，可能同时存在未验证项 |
| 2 | 规格、报告或选择无效，无法按要求执行 |
| 3 | 未得到完整证据，包含跳过、预期失败、缺失实例或输入改变 |

每轮在 `test-results/verification/<运行编号>/` 独立写入 `report.md` 和 `report.json`。记录测试入口、阶段、源码行、错误类别、状态和输入摘要，省略参数、环境变量、输出和异常正文。无法识别内部失败位置时显示测试入口行。Python 参数逐项计数。Node 按顶层用例计数，嵌套的跳过或待办会使上层结果缺证。

HTTP 联测由[本机服务](../../tests/interop/http_gateway.py)和[独立 SDK 进程](../../tests/interop/vendors.py)共同执行。Chat Completions、Responses、Messages、Gemini 各自返回一次结果。遗漏、重复或没有报告时，即使进程正常退出也不能通过。原服务脚本路径仍可用于选例。

输入摘要覆盖受检工作区的公开源码、规格、测试、SVG 素材、根级 pytest 配置和锁文件。运行期间应保持这些输入稳定。复验时每个场景单独对比 AD 文件、TD 所选方法与绑定、入口测试文件。HTTP 联测同时比较服务脚本、客户端脚本和版本清单。摘要不能证明运行环境相同，夹具与依赖变化仍需人工审核。

复验包括原来未通过的场景。进程中断或额外回归失败时重跑原范围。未绑定的额外失败用例改名、删除而缺少对应结果，仍记为未验证。若绑定用例改名，将先检查选择器，更新 TD 后再比较映射与测试变化。参见[本项目实际纠偏记录](../../docs/acceptance.md)。

## 新增预期

1. 先按[设计记录流程](../../specs/index.md#追溯记录)更新用户要求、备选方案和已采纳决定。迁移基线需注明契约来源。
2. 在对应[AD](../../specs/templates/ad.md)写下行为 B、不变量 I 和验收 A。给出能区分正确与错误实现的外部事实，保留编号。
3. 按 [TD 模板](../../specs/templates/TD.toml)为每个 A 指定控制条件、观察方法、要求 ID 与确切用例。可绑定顶层 `test_` 函数、字面标题的 `node:test` 或内置的 HTTP 客户端验收。TD 不执行任意命令。
4. 先证实测试能捕获偏差，再实现与复验。不能仅为通过检查而修改验收标准、删除失败用例或将它标记为可跳过。
