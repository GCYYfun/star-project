# 接入与体验验收

## 第三方 AC　2026-12-26

按 [P-0011](../specs/proposals/P-0011-external-ac.md) 与 [TD-AC](../specs/domains/ac/TD.toml) 复验。运行 `uv run --frozen star-verify run P-0011 --offline`。先验证三种线路的外部程序与版本化能力表，再在真实浏览器输入随机暗号，核对离岛前后同一线程的消息编号。第三方控制器恢复时可只连接目录与信箱。示例采用规则回复，触屏验证使用浏览器移动视口。[复现步骤](../examples/ac/README.md)

## 规格与纠偏　2026-12-26（此前基线）

[从用户结果查场景](../specs/index.md#从用户结果定位验收) · [测试设计与证据规则](../specs/domains/testing/AD.md) · [执行与复验](../devtools/verification/README.md)

**本次全量 80 个场景通过，无失败、未验证或排除项。** 在锁定依赖的独立副本中使用 Python 3.13、Node 24、Chromium 和原版 SWP 的独立解释器执行 `uv run --frozen star-verify run --offline`。结果仅适用于本地验证环境。

| 核对对象 | 本轮结果 |
| --- | --- |
| 规格与测试 | 14 个领域、25 项有编号的要求、101 条行为与不变量。80 个场景绑定 326 个不同入口，40 个入口由多个场景共享 |
| 真实执行 | 612 个 Python 实例、2 个 TypeScript SDK 测试、28 个网页测试、4 个官方 HTTP 接口，共 646 项通过。数量已包含 13 个额外入口的回归，旧邮箱示例不能单独证明当前网络协议可用 |
| 构建与安装 | Ruff、三个前端工程的类型检查和构建通过。11 个 Python 项目生成 wheel。验证器独立安装后能识别重复计数并复验修复 |
| 空目录接入 | 三包 SDK 跑通 Human、Agent、World 的 WS、QUIC json1、QUIC pb1 和混合接入。六包 SDK 另核验契约导出、独立站点、TypeScript 声明与 Node 调用 |

工作区模式 `--workspace` 明示排除依赖独立原版 SDK 的 `AD-PROTOCOL/A11` 与 `AD-IDENTITY/A5`。本次全量包含这两项。每轮本机报告保存在 `test-results/verification/<运行编号>/`，不进版本库。

| 验收范围 | 可重复的观察 |
| --- | --- |
| [AD-MODEL/A2](../specs/domains/model/AD.md#验收) | 语言流先报告有效的零用量，再上报负数、字符串或布尔值。三组反例原先都能通过。修复后拒绝整个无效片段、关闭上游，只保留最后一次有效用量。同一组 20 个实例通过 |
| [AD-MODEL/A4](../specs/domains/model/AD.md#验收) | 自定义 Provider 返回未经校验的值对象副本。原先五组非法响应被接受或误分类。重验返回类型、候选、置信度与用量后，同一组 13 个实例通过 |
| [AD-MEMORY/A1](../specs/domains/memory/AD.md#验收) | 早期实现会在拒绝保存时写入整句。扩展到「别把…记下来」、确认语、翻译询问，再加入「记住了没有」「别再记」等输入。最后一组从 6 失败、20 通过变为 26 通过。正常请求仍能保存，聊天历史可读。中文规则仅覆盖已识别的说法 |
| [AD-LINK/A2](../specs/domains/link/AD.md#验收) | 两位同名玩家各自接近并添加摆渡人。关闭游戏、重启服务后，两条历史各自保持原编号，Link 中各自只得到本人的回答，公开世界不含私人标记 |
| [AD-GAME/A3](../specs/domains/game/AD.md#验收) | [控制到达时序](../tests/test_meeting_delivery.py)，正常重复投递仅一次问候，改道、重连、换目标均不误授见面资格。临时分别模拟丢问候、误发通知、漏断线、旧票据生效，四项测试都能检出错误 |
| [AD-IDENTITY/A5、A6](../specs/domains/identity/AD.md#验收) | 缺少参考 SDK 时独立接替场景为未验证，恢复独立解释器后按原报告通过。三种绑定上仅提供 `scene` 的节点均拒绝必需的 `direct`，可选时报告缺失 |
| [AD-TESTING/A3–A5](../specs/domains/testing/AD.md#验收) | 曾复现等长同时间戳改动读取旧断言、按前缀误排除本地测试、改名丢失额外失败。现在逐轮隔离字节码缓存、精确排除并保留旧失败的缺证状态 |
| [AD-TESTING/A4](../specs/domains/testing/AD.md#验收) | Node 父用例成功时，嵌套的跳过与待办曾误报通过。现按未验证处理并定位子项行号，避免写入动态标题 |
| [AD-GATEWAY/A5](../specs/domains/gateway/AD.md#验收) | 临时省略 Gemini 调用时，原脚本退出 0 使整项误报通过。改为四份接口结果后同样退出 0，验证器认定三项通过、一项缺证。恢复调用后四项均通过，报告标记了测试脚本变化 |

**过程中出现的失败**

- 初始工作区有两项 SWP 网页测试报告工具契约不兼容。目录推送改动完成后，独立复验三个报文用例均通过。
- 首轮全量 71 个场景通过，9 个失败。7 个失败实例包括两次相遇断言、四次 AUI 超时与一次协议网页超时。AUI 和 SWP 在此期间也有独立变更，跨版本复验需核对新旧测试。
- [真实相遇](../tests/test_meetings.py)原先在中断前多查一次概览。受控延迟可让居民在中断前完成核验，此时按 [Game B3、I2](../specs/domains/game/AD.md#验收) 应保留已建立的关系。现分开断言核验前中断与核验后停止，原超时、真实投递和权限核对仍保留。原始失败没有时序记录，无法断言每次都由同一原因引起。
- 首轮隔离副本的 3D 共建用例曾失败一次，影响 Game A1、A4。保持原测试与判据，单独连续五轮及按原报告的组合复验通过。首次原因尚未查明。
- [双人访问](../tests/web/visit.test.mjs)在不同轮次分别于点击交谈、第二人入场超时，单独运行曾通过。一条共享用例失败会同时影响 Conversation A1、Game A3、Link A2。保留原超时和断言，按报告复验，具体原因待核实。
- 第二轮 79 个场景通过。[独立观测](../specs/domains/protocol/AD.md#验收) A7 在客户端结束迭代后立即检查了远端订阅。16 次 QUIC 对照中有一次服务端晚 16.63 毫秒确认解绑。按 B6 在服务端解绑时取证，并检查另一名读者仍能接收新批次。保留 7 秒上限，10 个实例复验通过。

验收以同一轮证据为准，历史结果和复验结果不相加。受控模型用于核对行为，未调用付费服务。内置居民的跨端会话、外部 AC 的独立接替分别验证，仍按[外部角色迁移阶段](ac/rollout.md)界定适用范围。

## Gateway 与三类客户端　2026-12-20

[复验命令](../examples/swp/README.md) · [角色契约](../examples/swp/contracts.py) · [端到端断言](../tests/test_swp_clients.py) · [管理接口](../apps/star-gateway/SESSIONS.md)

| 验证范围 | 结果 |
|---|---|
| 工作区回归 | Python 512 项通过，未跳过。TypeScript SDK 2 项、浏览器 18 项通过。Ruff、Svelte 检查和生产构建通过 |
| 四个独立进程 | WS 0.1、QUIC 0.4 json1 和 pb1 各跑一轮。混合模式下 Human 用 WS，Agent 通过 QUIC pb1 写入，Human 从 WS 读回同一状态 |
| 状态与权限 | Human 直接写入被拒，版本保持 0。委托 Agent 后收到三阶段回执，事件与世界状态一致。亮度 8，版本 1 |
| 断开与恢复 | 新 Human 进程使用新票据和原动作编号，收到相同终态编号。版本仍为 1，撤销后无法再换票。另测 World 离线后清理连接仍保留原动作异常 |
| 三包独立安装 | 从开发包安装 Model、SWP、Gateway，四种模式通过。另复制测试和原版客户端驱动复验 310 项通过。原版程序经 WS、QUIC json1 和 pb1 使用 Gateway 一次性票据 |
| 完整 SDK 安装 | 加入 Game、Agent、Link 及星港依赖，含 3 项游戏互通测试共 313 项通过。浏览器 SDK 声明和 Node ESM 调用验证通过 |
| 模型接口 | Agent 经 Star Model 调用本机 HTTP 生成接口。原生决策用独立测试提供方验证。官方客户端的 Chat Completions、Responses、Messages 和 Gemini 均通过文本、流式与函数回传测试 |

各环境的用例有重叠。三包示例使用临时会话和离线 Echo，验证链路与权限。Agent 按固定流程行动，未调用外部模型。进程重启后的长期身份由下方 Directory 用例单独验证。

## 工作区重构验证

在仅包含待纳入版本管理文件的临时副本中，从锁文件安装 uv 与 pnpm 工作区。所有存档、凭据和监听端口均用于本地测试。以下各项有重叠，独立复验不重复计数。

| 范围 | 验证结果 |
|---|---|
| 工作区 | Python 458 项通过，未跳过。包括[依赖约束](../tests/test_architecture.py)、启动命令、存档迁移和独立原版 SWP 互通。Ruff 检查与格式检查通过 |
| 客户端 | Game 和 Link 的 Svelte 检查均为零错误、零警告，生产构建成功。TypeScript SDK 2 项、前端 18 项全部通过，未跳过 |
| 发行包 | 十个 Python 项目均能构建 wheel。六包 SDK 在空目录安装，AC 能力表重新导出一致。浏览器包通过 TypeScript 与 Node ESM 验证 |
| 独立节点 | 仅安装四个 Star 包的节点复跑 14 项测试。仅安装 SWP 的程序与原版客户端轮换接管，位置和物资保留 |
| 网关 | 使用官方 SDK 对本机测试服务验证 OpenAI Chat Completions、Responses、Anthropic Messages 和 Gemini 的文本、流式输出及工具调用。此次未请求真实模型 |
| 评测 | 虚拟时钟推进 1,440 分钟。WS、QUIC json1 和 pb1 各完成 45 次动作验证，并发度为 3 |

后文带日期的结果为此前阶段记录。当时星港与独立 AC 节点各有存档。新增的[星港接入](ac/README.md)单独验证。

## 用户能体验什么

| 场景 | 通过依据 |
|---|---|
| [相遇与离岛](../tests/web/visit.test.mjs) | 两名玩家同场，各自与居民交谈。离岛后身份和各自的私信保留，互不可见 |
| [探索与共建](../tests/web/rpg.test.mjs) | 转动跟随镜头、切换全岛、采集和投入木材。退出后邀请摆渡人共建，收到完工通知，返回后过桥取得晶石 |
| [结伴探险](../tests/web/outings.test.mjs) | 守塔人选择地点，玩家实地调查。手机视口下的 Link 复述同一条线索 |
| [多人竞争](../tests/web/competition.test.mjs) | 另一位玩家先取得物资。恢复期间按键无重复请求，随后本人收到两份木材 |
| [断线与重启](../tests/test_harbor_integration.py) | 设备重连可补收，重复投递不重复履约，撤权生效。服务重启后同一关系仍能续聊 |

## Directory 长期身份与角色授权　2026-12-18

[复验命令](../apps/star-gateway/docs/directory/README.md) · [职责边界](../apps/star-gateway/docs/directory/DESIGN.md) · [外部程序](../examples/directory_agent.py)

该阶段 Python 工作区 437 项全部通过，未跳过。另在解压目录复跑其中 14 项 Directory 测试，全部通过。节点只安装 Gateway、Model、SWP 和 Game 四个 Star 包。外部程序在另一解释器运行，其中只安装通用 SWP 及其第三方依赖。

| 场景 | 实际结果 |
|---|---|
| [四次接入](../examples/verify_directory.py) | WS 采到两份木材后强制结束 Agent 进程，QUIC json1 重启同一程序，重启整个节点后用 pb1 恢复，最后轮换授权并切换实现。`subject_id`、姓名、身份、位置和背包保持一致，四个 `peer_id` 和四个场内身体各不相同，`epoch` 依次为 1、2、3、4 |
| [原版替换](../tests/interop/reference_ac.py) | 另一套独立安装的原版 AgentConnector 只收到单次票据与公开证书，完成发现、激活、加入、读取原背包和释放 |
| [并发与隔离](../tests/test_directory.py) | 九个跨线路申请只成功一次。并发轮换按授权版本只接受一次。相同姓名的角色能分别出现，撤销其中一方不影响另一方。旧凭据、旧票据、旧代次和释放后重放的背包请求均不能越权 |
| [事务与协议](../tests/test_directory.py) | 注入激活和续租异常，确认不消耗控制代次、不延长控制期限。公开的两份能力表均与三条线路上的实际发现结果一致 |

覆盖的是独立 AC 节点。传统星港、3D 客户端和 Link 的已有验收结果不代表已经使用 Directory。

## 独立 Gateway　2026-12-18

[接入与复验命令](../apps/star-gateway/SESSIONS.md) · [部署边界](../apps/star-gateway/DESIGN.md)

Gateway 阶段工作区 Python 测试共 423 项，全部通过，未跳过。下方的 107 项独立安装测试在解压目录复跑，与工作区用例重叠。工作区使用 aioquic 1.9.3，解压验证使用 1.3.0。

| 环境 | 操作与结果 |
|---|---|
| 解压安装 | Python 3.13 隔离环境只安装 Model、SWP、Gateway 三个 Star 包及第三方依赖。104 项网关测试和 3 项原版接入测试全部通过。包内 24 个文件的 SHA-256 校验通过 |
| [原样启动示例](../apps/star-gateway/managed.toml) | 8720 到 8723 四个端口同时启动。`/healthz` 返回 200，管理端正确报告 station 未上线。WS 和 QUIC 签发及撤销均成功，发送 SIGTERM 后进程正常退出 |
| [原版 SDK](../tests/test_gateway_interop.py) | 用正式 CLI 启动网关。独立进程仅拿到一次性票据，分别经 WS 0.1、QUIC 0.4 json1 和 pb1 完成发现、调用和回执校验 |
| [重复连接](../apps/star-gateway/tests/test_admission.py) | 三种连接各跑 15 轮。拒绝越权后继续发现和双向收发，断开后补票并以原编号重试，服务只执行一次，最后撤销授权。共 45 轮通过 |
| [厂商客户端](../tests/interop/http_gateway.py) | 解压后使用官方 SDK 访问网关。Chat Completions、Responses、Messages 和 Gemini 的文本、流式输出和函数往返通过。上游使用本地测试服务 |
| [真实 OpenAI](../tests/interop/gateway_live.py) | 首轮生成返回 HTTP 502，原因未确定。复测时 `gpt-6.2-sol` 通过 Responses 返回 `PONG`，`gpt-6-luna` 通过 Decisions 选择 `stopped`。只验证单次请求链路 |

复验中修复了 WS 正常关闭后身份释放滞后、读取任务意外失败时客户端会话未释放，以及 QUIC 收到路由拒绝时误重置已结束的请求流。[QUIC 回归测试](../packages/star-world-protocol/tests/test_quic.py)分别覆盖空响应先到和控制诊断先到。

动态授权保存在单进程内，重启即失效。现有星港仍使用自己的接入流程，外部 AC 的跨端续聊尚待联调。

## 其他独立验证

| 项目 | 验证方式 |
|---|---|
| [原版互通](../tests/test_swp_interop.py) | 8 项进程间测试。WebSocket 0.1 双向接入。原版 QUIC 客户端分别用 json1、pb1 访问新业务和观测端点，新客户端访问原版 JSON World。原 AgentConnector 进岛后，其移动能由 WS 客户端观察 |
| [第三方接入](integration.md) | 校验开发包摘要，解压到空目录、安装六个 wheel 和独立 TypeScript 项目。标准编译器重建的 50 种 Protobuf 消息描述符逐字节一致，12 组样例双编码对应，并由编译生成的客户端反向构造动作 |
| [连接恢复](../tests/test_connection_recovery.py) | 三种绑定均强制断线，旧处理器先退出。再用同一动作编号核对建材交付，两份回执一致，库存只增加一次。[外部探路员](../tests/test_scout.py)途中断线后仍完成一次调查 |
| [网关](../tests/interop/vendors.py) | 独立官方 Python SDK 验证 Chat Completions、Responses、Messages、Gemini。文本、SSE 和函数来回均通过。上游为本机测试 Provider。另测五种格式互转与错误终态 |
| [真实推理](../examples/verify_live.py) | 玩家接入前，两位居民通过 OpenAI Decisions 得到判断。一次采用模型选择，一次低置信回到本地策略。Responses 对话跨端记住测试暗号，助手经守塔人读取栈桥所需材料，未触发施工 |

## 现有存档

迁移前用 SQLite 在线备份，先在副本上升级、关闭和重开。原存档升级后复核完整性以及设备、关系、历史记录数量。启动服务后，两名居民在玩家接入前都得到真实模型选择，守塔人和摆渡人的置信度分别为 0.60 和 0.85。两次移动及随后的现场操作都获得世界终态。每次运行可能有不同选择。

## 无人值守

[模拟时钟](../benchmarks/src/star_benchmarks/suites/fieldwork.py)推进 24 小时，使用实际规划、移动、资源与体力规则。守塔人和摆渡人各发现三处地标，分别完成 1,194 和 1,178 次采集，均有进食和休息。两人同轮前往同一处巡查的次数为零。拆分候选规则前后的统计逐项相同。该实验排除了公网、模型和实际等待时间。

## 回环测量

每种绑定预热后执行 1,000 个水位查询，并发 8。逐次核对受理、进度、唯一终态与业务值。两轮使用相同命令，系统负载不同。

| 绑定 | 第一轮完成数/秒 | 第一轮 P95 | 第二轮完成数/秒 | 第二轮 P95 |
|---|---:|---:|---:|---:|
| WS 0.1 | 165 | 111.12 ms | 1,376 | 7.08 ms |
| QUIC 0.4 json1 | 85 | 219.90 ms | 690 | 12.84 ms |
| QUIC 0.4 pb1 | 116 | 109.28 ms | 538 | 16.93 ms |

WebSocket 在本机使用明文，QUIC 含 TLS。以上反映本机完整 SDK 与路由的开销。真实广域网、并发连接上限、故障接管和长期运维仍待验证。

## 复现

先按[验证指南](../devtools/verification/README.md)安装根项目、AUI 与 Playwright Chromium。执行 `uv run --frozen star-verify run --workspace` 可复现 [CI](../.github/workflows/check.yml) 的行为范围，明确排除两个需要独立原版的场景。

全量验证时，设置 `SWP_REFERENCE_PYTHON` 指向单独安装原版 SDK 的 Python 绝对路径，再执行 `uv run --frozen star-verify run`。原生测试因缺少参考实现而跳过时，对应验收记为未验证。设置 `STAR_SWP_PYTHON` 可让 AC 程序仅使用独立安装的 SWP。第三方 HTTP 验证只向临时回环服务发送请求，首次运行由 uv 安装[固定版本](../tests/interop/vendors.txt)。

定位问题或复现专项评测时可单独使用以下命令。

```sh
pnpm check && pnpm build && pnpm test:sdk
pnpm --dir aui check
uv run --frozen python -m pytest -q -W error -ra
pnpm test:web
uv run --frozen python -I tests/interop/http_gateway.py
uv run --frozen star-launcher demo
uv run --frozen python -m star_benchmarks.suites.fieldwork --minutes 1440
uv run --frozen python -m star_benchmarks.suites.transport --count 1000 --concurrency 8
```

单独执行 `uv run --frozen python -m examples.verify_live --openai-env /path/to/.env` 验证真实 OpenAI 路径，会发生 API 费用。部署范围见[实现边界](architecture-review.md)。
