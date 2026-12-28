# Star Space 规范索引

[项目宪章](../AGENTS.md) · [用户提案](proposals/) · [模块目录](domains/) · [文档模板](templates/)

根目录的 `AGENTS.md` 统一定义 SDD、模块边界、编码、Git 协作与验收规范。查目标行为时先找模块的生效 AD。查设计原因时沿 AD → ADR → RFC → Proposal 回溯。查某个用户要求的覆盖范围时，从 Proposal 正向查到每个受影响的 AD 和验收条款。

## 模块与现有依据

下表按设计职责组织。AD 给出验收判据，TD 说明控制条件和具体用例。最后一列列出契约与迁移依据。未采纳的建议仍是草案。

[验证与纠偏指南](../devtools/verification/README.md) · `uv run --frozen star-verify check` 检查规格，`uv run --frozen star-verify trace P-0006` 从要求查测试，`uv run --frozen star-verify run AD-PROTOCOL/A10` 定向验证。

| 模块 | 设计范围 | 生效 AD 与测试设计 TD | 现有契约、设计或实现说明 |
| --- | --- | --- | --- |
| [protocol](domains/protocol/) | SWP 通信与互操作 | [AD-PROTOCOL](domains/protocol/AD.md) · [TD-PROTOCOL](domains/protocol/TD.toml) | [接入规范](../packages/star-world-protocol/spec/README.md) · [恢复](../packages/star-world-protocol/spec/recovery.md) · [pb1](../packages/star-world-protocol/spec/pb1.md) · [业务类型](../packages/star-world-protocol/spec/business-types.md) |
| [model](domains/model/) | 模型能力与适配 | [AD-MODEL](domains/model/AD.md) · [TD-MODEL](domains/model/TD.toml) | [模型与服务边界](../packages/star-model/DESIGN.md) |
| [agent](domains/agent/) | 感知、决策、执行与回执 | [AD-AGENT](domains/agent/AD.md) · [TD-AGENT](domains/agent/TD.toml) | [运行约定](../packages/star-agent/DESIGN.md) |
| [gateway](domains/gateway/) | 接入、认证和路由 | [AD-GATEWAY](domains/gateway/AD.md) · [TD-GATEWAY](domains/gateway/TD.toml) | [独立接入](../apps/star-gateway/DESIGN.md) · [会话](../apps/star-gateway/SESSIONS.md) |
| [identity](domains/identity/) | 长期身份与控制授权 | [AD-IDENTITY](domains/identity/AD.md) · [TD-IDENTITY](domains/identity/TD.toml) | [Directory 设计](../apps/star-gateway/docs/directory/DESIGN.md) · [能力表](../apps/star-gateway/contracts/ac/1/directory.json) |
| [ac](domains/ac/) | 第三方 AC 端到端接入 | [AD-AC](domains/ac/AD.md) · [TD-AC](domains/ac/TD.toml) | [Profile 1](../docs/ac/profile-1.md) · [接入说明](../docs/ac/README.md) |
| [world](domains/world/) | 世界状态、在场与动作裁决 | [AD-WORLD](domains/world/AD.md) · [TD-WORLD](domains/world/TD.toml) | [世界能力表](../apps/star-game/contracts/ac/1/world.json) · [星港](../apps/star-game/worlds/harbor/README.md) · [预留内核](../packages/star-world/README.md) |
| [game](domains/game/) | 游戏交互、场景与客户端 | [AD-GAME](domains/game/AD.md) · [TD-GAME](domains/game/TD.toml) | [体验](../apps/star-game/web/PRODUCT.md) · [设计](../apps/star-game/web/DESIGN.md) |
| [link](domains/link/) | 联系关系与跨端访问 | [AD-LINK](domains/link/AD.md) · [TD-LINK](domains/link/TD.toml) | [服务](../apps/star-link/README.md) · [体验](../apps/star-link/web/PRODUCT.md) · [设计](../apps/star-link/web/DESIGN.md) |
| [conversation](domains/conversation/) | 现场交谈与私聊边界 | [AD-CONVERSATION](domains/conversation/AD.md) · [TD-CONVERSATION](domains/conversation/TD.toml) | [现有功能](../docs/features.md) · [跨端连续性草案](../docs/ac/continuity.md) |
| [memory](domains/memory/) | 个人记忆的归属、可见性与遗忘 | [AD-MEMORY](domains/memory/AD.md) · [TD-MEMORY](domains/memory/TD.toml) | [笔记接口](../apps/star-link/README.md) · [现有验收记录](../docs/acceptance.md) |
| [testing](domains/testing/) | 规格校验、选例、证据与复验 | [AD-TESTING](domains/testing/AD.md) · [TD-TESTING](domains/testing/TD.toml) | [宪章第 3、6 节](../AGENTS.md) · [验证工具](../devtools/verification/README.md) |
| [launcher](domains/launcher/) | 本机部署与进程交接 | [AD-LAUNCHER](domains/launcher/AD.md) · [TD-LAUNCHER](domains/launcher/TD.toml) | [本机命令表](../devtools/launcher/README.md) |
| [benchmarks](domains/benchmarks/) | 居民行为与传输评测 | [AD-BENCHMARKS](domains/benchmarks/AD.md) · [TD-BENCHMARKS](domains/benchmarks/TD.toml) | [评测条件](../benchmarks/README.md) |
| [aui](domains/aui/) | Svelte 动效、AI 交互与输入可视化 | [AD-AUI](domains/aui/AD.md) · [TD-AUI](domains/aui/TD.toml) | [使用说明](../aui/README.md) · [公共入口](../aui/src/lib/index.ts) |

## 从用户结果定位验收

下表整理本项目对话中迁移前的用户原话节选。原对话缺少逐条时间和历史决策编号。这里区分已有契约和仍待设计的部分，不补造采纳记录。使用 `star-verify trace` 加表中任一场景 ID 可查到判据与用例。

| 用户原话节选 | 可核对的现行承诺 | 验收边界 |
| --- | --- | --- |
| 「有一个很好的 Model 抽象」 | `AD-MODEL/A4` 替换决策提供方，`AD-GATEWAY/A5` 对照不同客户端方言 | 本机受控上游验证契约。真实模型效果另验 |
| 「尤其还要有面向开发者使用的 SDK 接口」 | `AD-PROTOCOL/A11` 原版互通，`AD-GATEWAY/A7` 三类客户端互相委托与重连 | WS、QUIC 及混合连接。可达性不授予业务权限 |
| 「我感觉 Agent 好像并没有自主决策」 | `AD-AGENT/A1`、`AD-AGENT/A2`、`AD-BENCHMARKS/A1` 分别检查唤醒、实际选择和长期效果 | 离线策略与受控模型能验证行动链。自然度和长期人格仍需独立评价 |
| 「第三人称跟随，能转动镜头、拉远看全岛」 | `AD-GAME/A1` 桌面与移动端实际操作，`AD-WORLD/A1` 验证服务端移动规则 | 本机浏览器和模拟触屏，真实移动设备体验另验 |
| 「离开游戏之后还能在 Starlink 上与 Agent 继续交互」 | `AD-LINK/A2` 两名玩家隔离，`AD-GAME/A5` 探险续聊，`AD-MEMORY/A3` 遗忘后不再提示旧内容 | 原有居民按本人身份，第三方另见 `AD-AC/A6` |
| 「任何遵守 Star World Protocol 的 Agent 都可以作为 AC 接入游戏」 | `AD-IDENTITY/A4`、`AD-IDENTITY/A5` 验证外部程序接替，`AD-IDENTITY/A6` 核对缺少私聊模块时的响应 | `AD-AC/A1` 至 `AD-AC/A6` 分别验收模块协商、相遇、授权和独立进程的游戏与门户续聊 |

## 跨模块资料

[ECS 内核](../packages/star-world/README.md)、[观测工具](../devtools/observability/README.md)和[网页启动器](../devtools/launcher/web/README.md)目前是预留骨架。星港世界规则、协议观测通道和命令行启动器分别按 World、Protocol 和 Launcher 验收。

- [当前架构与依赖方向](../docs/architecture.md)、[实现边界](../docs/architecture-review.md)、[接入指南](../docs/integration.md)和[架构测试](../tests/test_architecture.py)可用于核实现状。
- [结伴探险](../docs/companions.md)与[共建邀请](../docs/initiative.md)描述跨模块体验。
- [外部 AC 接入提案](../docs/ac/README.md)包含[契约草案](../docs/ac/protocol.md)、[耦合分析](../docs/ac/coupling.md)和[分阶段验收](../docs/ac/rollout.md)。已发布能力以对应的正式契约为准。

## 追溯记录

[AD-PROTOCOL](domains/protocol/AD.md) 记录 SWP 的现行架构与契约。可从[交互式架构图](domains/protocol/architecture.html)查看组件协作，从[目录结构](domains/protocol/AD.md#目录结构)定位源码。B1–B7 和 A1–A11 是迁移前已有的协议基线，没有对应的历史决策记录。

| 用户要求 | 方案 | 决定 | 生效范围 |
| --- | --- | --- | --- |
| [P-0001 四终端交互](proposals/P-0001-swp-demo.md) · accepted | [RFC-PROTOCOL-0001 协商与裁决](domains/protocol/rfcs/RFC-0001.md) · accepted | [ADR-PROTOCOL-0001 World 裁决](domains/protocol/adrs/ADR-0001.md) · accepted | [AD-PROTOCOL](domains/protocol/AD.md) · active，仅 B8、A12 |
| [P-0002 单页观察](proposals/P-0002-swp-web.md) · accepted | [RFC-PROTOCOL-0002 网页终端](domains/protocol/rfcs/RFC-0002.md) · accepted | [ADR-PROTOCOL-0002 展示真实输出](domains/protocol/adrs/ADR-0002.md) · accepted | [AD-PROTOCOL](domains/protocol/AD.md) · active，仅 B9、A13 |
| [P-0003 查看报文](proposals/P-0003-swp-packets.md) · accepted | [RFC-PROTOCOL-0003 核实协商](domains/protocol/rfcs/RFC-0003.md) · accepted | [ADR-PROTOCOL-0003 真实信封](domains/protocol/adrs/ADR-0003.md) · accepted | [AD-PROTOCOL](domains/protocol/AD.md) · active，仅 B10、A14 |
| [P-0004 四端时序图](proposals/P-0004-swp-sequence.md) · accepted | [RFC-PROTOCOL-0004 消息粒度](domains/protocol/rfcs/RFC-0004.md) · accepted | [ADR-PROTOCOL-0004 观察顺序](domains/protocol/adrs/ADR-0004.md) · accepted | [AD-PROTOCOL](domains/protocol/AD.md) · active，仅 B11、A15 |
| [P-0005 转发与能力](proposals/P-0005-swp-relay.md) · accepted | [RFC-PROTOCOL-0005 逐段核对](domains/protocol/rfcs/RFC-0005.md) · accepted | [ADR-PROTOCOL-0005 收发与目录](domains/protocol/adrs/ADR-0005.md) · accepted | [AD-PROTOCOL](domains/protocol/AD.md) · active，仅 B12、A16 |
| [P-0006 渐进发现](proposals/P-0006-swp-visibility.md) · accepted | [RFC-PROTOCOL-0006 目录筛选](domains/protocol/rfcs/RFC-0006.md) · accepted | [ADR-PROTOCOL-0006 移动后重新协商](domains/protocol/adrs/ADR-0006.md) · accepted | [AD-PROTOCOL](domains/protocol/AD.md) · active，仅 B13、A17 |
| [P-0007 主动通知](proposals/P-0007-swp-push.md) · accepted | [RFC-PROTOCOL-0007 目录差异](domains/protocol/rfcs/RFC-0007.md) · accepted | [ADR-PROTOCOL-0007 按接收者推送](domains/protocol/adrs/ADR-0007.md) · accepted | [AD-PROTOCOL](domains/protocol/AD.md) · active，B13、B14、A17、A18，替代 0006 的移动后重新协商 |
| [P-0008 规格驱动验证](proposals/P-0008-sdd-verification.md) · accepted | [RFC-TESTING-0001 验证方式](domains/testing/rfcs/RFC-0001.md) · accepted | [ADR-TESTING-0001 验收映射](domains/testing/adrs/ADR-0001.md) · accepted | [AD-TESTING](domains/testing/AD.md) · active，所有生效 AD 的测试设计与证据关联 |
| [P-0009 Svelte 动效库](proposals/P-0009-aui.md) · accepted | [RFC-AUI-0001 组件范围](domains/aui/rfcs/RFC-0001.md) · accepted、[RFC-AUI-0002 移植边界](domains/aui/rfcs/RFC-0002.md) · accepted、[RFC-AUI-0003 动效对照](domains/aui/rfcs/RFC-0003.md) · accepted、[RFC-AUI-0005 AI 交互模式](domains/aui/rfcs/RFC-0005.md) · accepted | [ADR-AUI-0001 原生组件](domains/aui/adrs/ADR-0001.md) · accepted、[ADR-AUI-0002 公开渲染器](domains/aui/adrs/ADR-0002.md) · accepted、[ADR-AUI-0003 交互时序](domains/aui/adrs/ADR-0003.md) · accepted、[ADR-AUI-0005 宿主驱动](domains/aui/adrs/ADR-0005.md) · accepted | [AD-AUI](domains/aui/AD.md) · active，B1–B6、B8、A1–A7、A9 |
| [P-0010 双向增量同步](proposals/P-0010-swp-watch.md) · accepted | [RFC-PROTOCOL-0008 观察目录](domains/protocol/rfcs/RFC-0008.md) · accepted | [ADR-PROTOCOL-0008 双向观察](domains/protocol/adrs/ADR-0008.md) · accepted | [AD-PROTOCOL](domains/protocol/AD.md) · active，B2、B8–B15、A12–A21，替代 0007 的业务通知机制 |
| [P-0011 第三方 AC 续聊](proposals/P-0011-external-ac.md) · accepted | [RFC-AC-0001 组合接入](domains/ac/rfcs/RFC-0001.md) · accepted | [ADR-AC-0001 相遇与线程](domains/ac/adrs/ADR-0001.md) · accepted | [AD-AC](domains/ac/AD.md) · active，A1–A6。关联身份 A7、世界 A6、游戏 A6、会话 A5 和 Link A5 |
| [P-0012 AUI 聊天页](proposals/P-0012-aui-chat.md) · accepted | [RFC-AUI-0004 组件与风格复用](domains/aui/rfcs/RFC-0004.md) · accepted | [ADR-AUI-0004 本地聊天预览](domains/aui/adrs/ADR-0004.md) · accepted | [AD-AUI](domains/aui/AD.md) · active，B7、A8 |
| [P-0013 AUI 交互与文档](proposals/P-0013-aui-interactions.md) · accepted | [RFC-AUI-0006 对话与文档](domains/aui/rfcs/RFC-0006.md) · accepted | [ADR-AUI-0006 任务与组件索引](domains/aui/adrs/ADR-0006.md) · accepted | [AD-AUI](domains/aui/AD.md) · active，B9–B10、A10–A12 |
| [P-0014 个人助手任务](proposals/P-0014-aui-tasks.md) · accepted | [RFC-AUI-0007 任务交互](domains/aui/rfcs/RFC-0007.md) · accepted | [ADR-AUI-0007 任务与回执](domains/aui/adrs/ADR-0007.md) · accepted | [AD-AUI](domains/aui/AD.md) · active，B11–B12、A13–A16 |
| [P-0015 星灵系列与流式文字](proposals/P-0015-aui-mint-stream.md) · accepted | [RFC-AUI-0008 外观与入场](domains/aui/rfcs/RFC-0008.md) · accepted | [ADR-AUI-0008 头像预设与增量过渡](domains/aui/adrs/ADR-0008.md) · accepted | [AD-AUI](domains/aui/AD.md) · active，B13、A17–A19 |
| [P-0016 个人助手输入](proposals/P-0016-aui-personal-input.md) · accepted | [RFC-AUI-0009 形象与输入](domains/aui/rfcs/RFC-0009.md) · accepted | [ADR-AUI-0009 个人助手](domains/aui/adrs/ADR-0009.md) · accepted | [AD-AUI](domains/aui/AD.md) · active，B13–B14、A20–A23 |
| [P-0017 个人助手与输入栏](proposals/P-0017-aui-composer.md) · accepted | [RFC-AUI-0010 单个助手预览](domains/aui/rfcs/RFC-0010.md) · accepted | [ADR-AUI-0010 输入操作](domains/aui/adrs/ADR-0010.md) · accepted | [AD-AUI](domains/aui/AD.md) · active，B13–B14、A24–A26 |
| [P-0018 AUI 发布前整理](proposals/P-0018-aui-library.md) · accepted | [RFC-AUI-0011 目录与示例](domains/aui/rfcs/RFC-0011.md) · accepted | [ADR-AUI-0011 文档与声明](domains/aui/adrs/ADR-0011.md) · accepted | [AD-AUI](domains/aui/AD.md) · active，B15、A27–A28 |
| [P-0019 AUI 家族画廊](proposals/P-0019-aui-gallery.md) · accepted | [RFC-AUI-0012 效果与任务](domains/aui/rfcs/RFC-0012.md) · accepted | [ADR-AUI-0012 画廊与示例](domains/aui/adrs/ADR-0012.md) · accepted | [AD-AUI](domains/aui/AD.md) · active，调整 B15、A27，新增 B16、A29–A30 |
| [P-0020 AUI 对话交互精简](proposals/P-0020-aui-agent.md) · accepted | [RFC-AUI-0013 Agent 展示层](domains/aui/rfcs/RFC-0013.md) · accepted | [ADR-AUI-0013 合并交互](domains/aui/adrs/ADR-0013.md) · accepted | [AD-AUI](domains/aui/AD.md) · active，调整 B12、B15–B16，新增 B17、A31–A33 |
| [P-0021 图文和交互回答](proposals/P-0021-aui-generative-ui.md) · accepted | [RFC-AUI-0014 生成与渲染](domains/aui/rfcs/RFC-0014.md) · accepted | [ADR-AUI-0014 回答 SDK](domains/aui/adrs/ADR-0014.md) · accepted | [AD-AUI](domains/aui/AD.md) · active，B18–B20、A53–A57 · [回答协议](../aui/INTERACTIVE.md) |
| [P-0022 星灵系列](proposals/P-0022-aui-xingling.md) · accepted | [RFC-AUI-0015 控件和迁移](domains/aui/rfcs/RFC-0015.md) · accepted | [ADR-AUI-0015 导出和选择器](domains/aui/adrs/ADR-0015.md) · accepted | [AD-AUI](domains/aui/AD.md) · active，调整 B13、A24、A28 |
| [P-0023 星灵状态反馈](proposals/P-0023-aui-xingling-motion.md) · accepted | [RFC-AUI-0016 状态与运动](domains/aui/rfcs/RFC-0016.md) · accepted | [ADR-AUI-0016 状态与画布](domains/aui/adrs/ADR-0016.md) · accepted | [AD-AUI](domains/aui/AD.md) · active，调整 B13，新增 A34–A35 |
| [P-0024 输入栏布局](proposals/P-0024-aui-composer-layout.md) · accepted | [RFC-AUI-0017 内容与空间](domains/aui/rfcs/RFC-0017.md) · accepted | [ADR-AUI-0017 单行与展开](domains/aui/adrs/ADR-0017.md) · accepted | [AD-AUI](domains/aui/AD.md) · active，调整 B14，新增 A36 |
| [P-0024 输入栏过渡](proposals/P-0024-aui-composer-layout.md) · accepted | [RFC-AUI-0018 编辑连续性](domains/aui/rfcs/RFC-0018.md) · accepted | [ADR-AUI-0018 文字与占位](domains/aui/adrs/ADR-0018.md) · accepted | [AD-AUI](domains/aui/AD.md) · active，调整 B14，新增 A37 |
| [P-0025 多附件输入](proposals/P-0025-aui-attachments.md) · accepted | [RFC-AUI-0019 多附件交互](domains/aui/rfcs/RFC-0019.md) · accepted | [ADR-AUI-0019 文件列表](domains/aui/adrs/ADR-0019.md) · accepted | [AD-AUI](domains/aui/AD.md) · active，调整 B7、B14，新增 A38–A39 |
| [P-0026 附件上传](proposals/P-0026-aui-uploads.md) · accepted | [RFC-AUI-0020 传输边界](domains/aui/rfcs/RFC-0020.md) · accepted | [ADR-AUI-0020 逐文件上传](domains/aui/adrs/ADR-0020.md) · accepted | [AD-AUI](domains/aui/AD.md) · active，调整 B7、B14、B15，新增 A40–A42 |
| [P-0027 附件预览](proposals/P-0027-aui-previews.md) · accepted | [RFC-AUI-0021 预览边界](domains/aui/rfcs/RFC-0021.md) · accepted | [ADR-AUI-0021 本地浏览](domains/aui/adrs/ADR-0021.md) · accepted | [AD-AUI](domains/aui/AD.md) · active，调整 B7、B14、B15，新增 A43–A45 |
| [P-0028 文字先行](proposals/P-0028-aui-text-first.md) · accepted | [RFC-AUI-0027 生成时序](domains/aui/rfcs/RFC-0027.md) · accepted | [ADR-AUI-0027 有序续写](domains/aui/adrs/ADR-0027.md) · accepted | [AD-AUI](domains/aui/AD.md) · active，B21、B23–B26、B28、A48–A49 · [首字实测](../aui/LIVE.md) |
| [P-0029 渐进式场景](proposals/P-0029-aui-progressive-scenes.md) · accepted | [RFC-AUI-0022 交付顺序](domains/aui/rfcs/RFC-0022.md) · accepted | [ADR-AUI-0022 闭合段](domains/aui/adrs/ADR-0022.md) · accepted | [AD-AUI](domains/aui/AD.md) · active，B19、B23、B26–B29、A50–A52 · [回答协议](../aui/INTERACTIVE.md) |
| [P-0030 真实 Chat](proposals/P-0030-aui-live-chat.md) · accepted | [RFC-AUI-0023 模型与动效](domains/aui/rfcs/RFC-0023.md) · accepted | [ADR-AUI-0023 增量与模型连接](domains/aui/adrs/ADR-0023.md) · accepted | [AD-AUI](domains/aui/AD.md) · active，B7、B21–B23、A58–A61 · [运行说明](../aui/LIVE.md) |
| [P-0031 Chat 首字](proposals/P-0031-aui-first-content.md) · accepted | [RFC-AUI-0024 首段等待](domains/aui/rfcs/RFC-0024.md) · accepted | [ADR-AUI-0024 一次性预热](domains/aui/adrs/ADR-0024.md) · accepted | [AD-AUI](domains/aui/AD.md) · active，B21、B24、A62 · [复测说明](../aui/LIVE.md) |
| [P-0032 Responses 直连](proposals/P-0032-aui-responses.md) · accepted | [RFC-AUI-0025 模型路径](domains/aui/rfcs/RFC-0025.md) · accepted | [ADR-AUI-0025 显式直连](domains/aui/adrs/ADR-0025.md) · accepted | [AD-AUI](domains/aui/AD.md) · active，B21、B24、B25、A63 · [在线复测](../aui/LIVE.md) |
| [P-0033 可编程回答](proposals/P-0033-aui-programs.md) · accepted | [RFC-AUI-0026 隔离计算](domains/aui/rfcs/RFC-0026.md) · accepted | [ADR-AUI-0026 可选修订](domains/aui/adrs/ADR-0026.md) · accepted | [AD-AUI](domains/aui/AD.md) · active，B19、B22、B26–B27、A64、A46–A47 · [回答协议](../aui/INTERACTIVE.md) |
| [P-0034 Interactive UI](proposals/P-0034-aui-interactive.md) · accepted | [RFC-AUI-0028 模块边界](domains/aui/rfcs/RFC-0028.md) · accepted | [ADR-AUI-0028 独立入口](domains/aui/adrs/ADR-0028.md) · accepted | [AD-AUI](domains/aui/AD.md) · active，B30、A65 · [Interactive UI](../aui/INTERACTIVE.md) |
| [P-0035 Interactive UI 文档](proposals/P-0035-aui-interactive-docs.md) · accepted | [RFC-AUI-0029 文档分层](domains/aui/rfcs/RFC-0029.md) · accepted | [ADR-AUI-0029 模块目录](domains/aui/adrs/ADR-0029.md) · accepted | [AD-AUI](domains/aui/AD.md) · active，B10、B15、B30、A66–A67 |
| [P-0036 Chat 几何示例](proposals/P-0036-aui-chat-geometry.md) · accepted | [RFC-AUI-0030 程序增量](domains/aui/rfcs/RFC-0030.md) · accepted | [ADR-AUI-0030 本地交互图](domains/aui/adrs/ADR-0030.md) · accepted | [AD-AUI](domains/aui/AD.md) |
| [P-0037 生成与等待](proposals/P-0037-aui-interactive-loading.md) · accepted | [RFC-AUI-0031 扩展与等待](domains/aui/rfcs/RFC-0031.md) · accepted | [ADR-AUI-0031 宿主视图与等待组件](domains/aui/adrs/ADR-0031.md) · accepted | [AD-AUI](domains/aui/AD.md) · active，B20、B23、B30、A70–A71 |
| [P-0038 交互区域反馈](proposals/P-0038-aui-interactive-region.md) · accepted | [RFC-AUI-0032 区域边界](domains/aui/rfcs/RFC-0032.md) · accepted | [ADR-AUI-0032 等待与完成](domains/aui/adrs/ADR-0032.md) · accepted | [AD-AUI](domains/aui/AD.md) · active，B23、B29、A71–A72 |
| [P-0039 Chat 公开演示](proposals/P-0039-aui-chat-modes.md) · accepted | [RFC-AUI-0033 Chat 入口与调试边界](domains/aui/rfcs/RFC-0033.md) · accepted | [ADR-AUI-0033 Chat 展示模式](domains/aui/adrs/ADR-0033.md) · accepted | [AD-AUI](domains/aui/AD.md) · active，B7、B21–B25、B31、A73–A74 |
| [P-0040 Chat 真实首字](proposals/P-0040-aui-star-latency.md) · accepted | [RFC-AUI-0034 真实调用路径](domains/aui/rfcs/RFC-0034.md) · accepted | [ADR-AUI-0034 Star Model 直连与预热](domains/aui/adrs/ADR-0034.md) · accepted | [AD-AUI](domains/aui/AD.md) · active，B21、B24、B25、B28、B31、A75–A76 |
| [P-0041 通用 SDD Skill](proposals/P-0041-sdd-workflow.md) · accepted | [RFC-TESTING-0002 工作流复用](domains/testing/rfcs/RFC-0002.md) · accepted | [ADR-TESTING-0002 模式与适配](domains/testing/adrs/ADR-0002.md) · accepted | [AD-TESTING](domains/testing/AD.md) · active，B7–B8、A7–A9 · [项目适配](../devtools/verification/sdd-adapter.md) |

新增或变更行为时，按 Proposal 分组登记关联文档的 ID、标题、链接与状态。尚未决策的分支保留在索引中，缺少的下游记录标为待定。生效 AD 同时在上方模块表中登记。

其余领域的业务基线由既有契约与已明确要求迁移，依据列在各 AD 中。P-0008 仅规定验证与追溯方法，不追认任何未实施的业务承诺。

## 模板和命名

以下路径相对于 `specs/`。复制模板后替换占位符，保留适用的章节。路径中的 `<domain>` 使用模块目录名，ID 中的 `<DOMAIN>` 使用其大写形式。`NNNN` 从 `0001` 开始递增，Proposal 全局编号，RFC 和 ADR 各自在模块内编号。ID 一经使用就不再分配。

| 类型 | 文件路径 | ID 示例 | 状态 |
| --- | --- | --- | --- |
| [Proposal](templates/proposal.md) | `proposals/P-NNNN-<slug>.md` | `P-0001` | `draft`、`accepted`、`rejected`、`superseded` |
| [RFC](templates/rfc.md) | `domains/<domain>/rfcs/RFC-NNNN.md` | `RFC-WORLD-0001` | `draft`、`accepted`、`rejected`、`withdrawn` |
| [ADR](templates/adr.md) | `domains/<domain>/adrs/ADR-NNNN.md` | `ADR-WORLD-0001` | `draft`、`accepted`、`superseded` |
| [AD](templates/ad.md) | `domains/<domain>/AD.md` | `AD-WORLD` | `draft`、`active`、`retired` |
| [TD](templates/TD.toml) | `domains/<domain>/TD.toml` | `TD-WORLD` | 继承同目录生效 AD 的范围，运行状态另记 |

## 关联与生效

元数据中的关联字段填写 ID 列表。维护索引时同时核对下列双向关系。

| 正向 | 反向 |
| --- | --- |
| Proposal 的 `rfcs` | RFC 的 `proposals` |
| RFC 的 `decisions` | ADR 的 `rfcs` |
| ADR 的 `affects` | 生效 AD 的 `decisions` 引用当前适用的 ADR |

每个生效 AD 的验收表列出 `A1` 等场景、关联的 `B1`、`I1` 等条款、前置与触发、可观察的判据。`TD.toml` 按场景编号一一对应。有关联提案的场景以 `P-0001/R1` 形式指定要求，须能沿采纳记录追溯到本 AD。

新 ADR 用 `supersedes` 指向被替代的 ADR。旧 ADR 保留历史影响范围和原始结论，完全被替代时标记为 `superseded`。AD 的 `depends_on` 指向依赖模块的 AD，外部契约用正文链接引用。

只有 `active` 的 AD 是当前模块目标。已有生效 AD 时，候选变动留在 RFC，决策采纳后再更新 AD。文档状态描述设计进度，交付情况另查测试与验收证据。
