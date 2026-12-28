# Star Space 架构

本文记录当前实现。下一阶段的设计、耦合清单和验收条件见[外部 AC 接入与跨端续聊提案](ac/README.md)。

**目标**　更换模型、承载、世界或客户端时，其他参与者仍能按同一套公开契约工作。

## 依赖方向

根目录只管理工作区与集成验证。各项目独立构建。下面列出直接依赖，网络连接单独说明。

| 所属 | 项目 | 允许的内部依赖 |
|---|---|---|
| 基础库 | [Model](../packages/star-model/README.md)、[World Protocol](../packages/star-world-protocol/README.md)、[World](../packages/star-world/README.md) | 各自独立。World 目前只有包骨架 |
| 基础库 | [Agent](../packages/star-agent/README.md) | Model、World Protocol |
| 组件库 | [AUI](../specs/domains/aui/AD.md) | 独立 pnpm 工程。预览站消费组件接口，组件不依赖星港和业务服务 |
| 应用 | [Gateway](../apps/star-gateway/README.md) | Model、World Protocol。Directory 归 Gateway |
| 应用 | [Game](../apps/star-game/README.md)、[Link](../apps/star-link/README.md) | 两个 Python 核心各自只依赖 World Protocol |
| Game 可选部署 | [独立 AC 节点](../apps/star-game/src/star_game/node/server.py) | `star-game[node]` 追加 Gateway |
| Game 可选部署 | [星港](../apps/star-game/worlds/harbor/README.md) | `star-game[harbor]` 追加 Model、Gateway、Agent、Link |
| 开发工具 | [Launcher](../devtools/launcher/README.md)、[Observability](../devtools/observability/README.md)、[Verification](../devtools/verification/README.md) | 不导入应用代码。Launcher 选择入口和网页路径，Verification 读取规格并调度原生测试 |
| 评测 | [Benchmarks](../benchmarks/README.md) | Agent、Game 的星港部署、Gateway、Model、World Protocol |

**构建边界**　uv 锁定十一个 Python 项目。pnpm 管理四个子项目。Game 与 Link 的 SvelteKit 页面只通过 `@star/swp` 和 `@star/contacts` 复用协议和会话能力。两个页面互不引用。基础库和应用均不依赖开发工具、评测或示例。[架构测试](../tests/test_architecture.py)核对 Python 依赖声明、实际导入与浏览器依赖。

**契约归属**　通用信封与传输规范归 SWP。[Directory](../apps/star-gateway/contracts/ac/1/directory.json) 和 [World](../apps/star-game/contracts/ac/1/world.json) 的能力表分别归 Gateway 与 Game。开发包按服务汇总，自动测试同时核对源码声明、发布文件和在线发现结果。角色偏好只存放在[星港角色目录](../apps/star-game/worlds/harbor/star_harbor/characters)。

**第三方 AC**　[星港 Profile 1](ac/profile-1.md)由[装配层](../apps/star-game/worlds/harbor/star_harbor/profile/)按需启用。Directory 和玩家账户提供可信主体，[World](../apps/star-game/src/star_game/encounters/)发放临时身体和相遇资格，[Inbox](../apps/star-link/src/star_link/direct/)按主体对保存私聊与联系。后两者通过注入的资格查询协作，互不导入。两个网页共享 [Direct](../apps/star-link/typescript/src/direct.svelte.ts)。[独立进程](../examples/ac/agent.py)只安装 SWP。

**部署边界**　`up harbor` 提供完整的内置居民体验。`up directory` 单独验证第三方控制程序的身份连续性。两套部署各自装配 Hub 和数据库。Game 通过注入的解析函数核对主体，Gateway 无需加载游戏。Link 的 `RelationshipStore` 只管理联系人和会话，原 SDK 名 `Directory` 作为兼容别名保留。

## 运行时

```text
Game 玩家 ─┐                           ┌─ World        位置、时间、材料、行动结果
Link 用户 ─┤                           ├─ Inbox        私有会话与授权
外部程序 ──┴─ SWP SDK ⇄ Gateway Hub ⇄ ┼─ Assistant    个人助手
                                        ├─ Keeper       守塔人
                                        └─ Ferryman     摆渡人

Agent ──── Star Model ──── Provider
HTTP 客户端 ──── Gateway 格式适配 ──── Star Model ──── Provider
```

星港以一个进程和 SQLite 装配多个身份。每个角色与世界分别建连。双承载时同一个服务在两个网络入口发布能力，共用执行账本，每个角色只运行一份日程。Hub 做认证和转发。业务端再检查调用人、位置和当前权限。内置常驻角色和独立探路员都使用 [Connector](../packages/star-world-protocol/src/star_world_protocol/connector.py) 恢复连接。已提交的业务动作按[原编号核对回执](../packages/star-world-protocol/spec/recovery.md)。Agent 在进程内调用模型 SDK，外部应用可走 HTTP。

星港把装配与工作分开。[Society](../apps/star-game/worlds/harbor/star_harbor/society.py) 创建依赖与存档。[网络绑定](../apps/star-game/worlds/harbor/star_harbor/contracts.py)先判定提供者、调用来源和许可。玩家命令只从认证得到的 [Member](../apps/star-game/worlds/harbor/star_harbor/access.py) 取身份，再交给[玩家操作](../apps/star-game/worlds/harbor/star_harbor/commands.py)。受信对端的动作由[角色协作](../apps/star-game/worlds/harbor/star_harbor/signals.py)处理。[会话任务](../apps/star-game/worlds/harbor/star_harbor/chats.py)负责消息排队、关联回信与委托，模型等待期间不占用数据库事务。

## 三条关键路径

1. **无人在线。** 居民按独立日程唤醒，经 SWP 读取[现场和约定](../apps/star-game/worlds/harbor/star_harbor/situation.py)。[日常活动](../apps/star-game/worlds/harbor/star_harbor/routines.py)与[协作履约](../apps/star-game/worlds/harbor/star_harbor/commitments.py)分别提供候选。[统一入口](../apps/star-game/worlds/harbor/star_harbor/opportunities.py)组合选项后交给 Agent 选择。先记录动作编号，再发给世界。收到终态后写入反馈，下一轮依据新事实重算。[运行约定](../packages/star-agent/DESIGN.md)
2. **相遇与离线。** 浏览器取得一次性连接票据，用户的持久身份由后端绑定。角色在游戏中核对距离，用户明确添加联系人。退出游戏后 Link 读取同一份私有历史。对话不会进入公共世界快照。[关系与授权](../apps/star-link/README.md)
3. **合作。** 同伴可选择目的地、请求另一位居民帮忙或提出工程。提议、授权、开工和交付是四个独立事实。断线时保留待确认操作，撤权后拒绝未授权的迟到操作。[探险](companions.md) · [工程](initiative.md)

## 可替换性

- 新 Provider 实现语言或决策接口，由宿主注册。网关仅转换其声明支持的字段。
- 新业务声明 `Payload`、`Operation`、`Topic`，发布提供方和身份许可。用[水位站](../examples/station.py)先验证双向通信。
- 新世界独立实现感知与效果，角色适配器负责把领域事实转成目标和候选。网络层无需认识业务名。接入、兼容和运行限制见[实施复盘](architecture-review.md)。

## 客户端的一致性

星港为两个界面提供同一个 `link.overview` 只读操作。个人资料、探险和邀请在同一次读取中投影，所有查询取自调用连接绑定的人。原有的 `link.profile`、`link.journey`、`link.proposals` 仍是三个独立契约，第三方可按需读取。

每条连接最多进行一次刷新。读取中发生的更新合并到紧随其后的一次读取。等待者必须等到包含自己那次更新的读取结束。断线作废旧连接的结果。公共活动、场景和私聊分别更新，画面的帧率不会影响世界动作的提交。

## 到达后交谈

玩家点击交谈时，客户端提交一次 `world.approach`。世界保存本次行程编号、发起的游戏连接和预计到达时间，生成路径，在同一事务内预约到达检查。普通 `world.walk` 和近距离 `link.meet` 保持独立，已有客户端可以继续自行控制。

到达后 World 经 SWP 通知指定居民。接收者再次检查行程是否仍有效、同一游戏连接是否在线、两人是否在交谈距离内。符合条件才记下见面并发送私有更新。新路线会取消旧行程。页面只为自己发起且已确认的行程打开对话。未加联系人之前，不会因路过就开放离岛私聊。
