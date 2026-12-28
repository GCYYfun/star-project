# 耦合清单与替换边界

> **历史设计材料**　本文保留改造前的分析与远期提案。第三方入岛、现场交谈和离岛续聊已在启用 AC 的星港实现。当前行为见[正式契约](profile-1.md)与[验收场景](../../specs/domains/ac/AD.md)。

[回到方案](README.md) · [接入契约](protocol.md) · [实施阶段](rollout.md)

**最短故障路径**　外部 Agent 能用 `world.join` 入场，3D 引擎按场景绘制身体。点击这个身体时，交互层却从 Link 联系人查对象。即使绕过界面直接发 `world.approach`，服务端也只接受 `POSITIONS` 中的目标。再往后，私信发给角色的网络地址，服务端期待对应的进程内任务队列。换模型无法改变其中任一步。

下表是当前代码的定位索引。P1 至 P5 对应建议改动的阶段，优先级按阻塞路径排序。文件名链接指向本次审阅时的位置。

## 入口、角色与世界

| 阶段 | 现有耦合 | 替换边界 |
|---|---|---|
| P1 | [角色配置](../../apps/star-game/worlds/harbor/star_harbor/world.toml)集中名片、码头与出生点。[加载器](../../apps/star-game/worlds/harbor/star_harbor/cast.py)仍要求两个预设岗位 | 名片归目录。地图配置出生区，World 分配身体。旧身份按来源迁移，未知类型隔离 |
| P1 | [access](../../apps/star-game/worlds/harbor/star_harbor/access.py#L16) 保留角色名，静态 TOML 将接入名哈希成用户，绑定单个频道。[accounts](../../apps/star-game/worlds/harbor/star_harbor/accounts.py#L87) 给浏览器写死目标 | 身份持久化，凭据和地址可轮换。只保留基础设施命名空间，授权按服务和用途发放 |
| P1 | [bindings](../../apps/star-game/worlds/harbor/star_harbor/bindings.py#L64) 预建路由邻接表。[contracts](../../apps/star-game/worlds/harbor/star_harbor/contracts.py#L55) 按角色名列出公开与内部操作 | Hub 维护双向网络许可，提供方维护业务许可。新角色只需连接获准服务，无需全员互连 |
| P1 | [双承载装配](../../apps/star-game/worlds/harbor/star_harbor/bindings.py#L101) 只给 WS 注入动态认证与许可，QUIC 使用已登记凭据。`game / link` 单选还影响 World 成员资格 | 两种承载复用 [Router 现有回调](../../packages/star-world-protocol/src/star_world_protocol/interaction/routing.py#L45)。登录有效、世界成员、私信可达分开判断。退出 World 不撤掉 Inbox 许可 |
| P1 | [society](../../apps/star-game/worlds/harbor/star_harbor/society.py#L52)、[minds](../../apps/star-game/worlds/harbor/star_harbor/minds.py#L46)、[绑定循环](../../apps/star-game/worlds/harbor/star_harbor/bindings.py#L239) 假定每个常驻角色都有本地 Agenda 或 Mind | 服务就绪度仅依赖必要服务。目录租约决定 AC 在线，本地 Agent 独立启动，允许零实例 |
| P1 | [island](../../apps/star-game/worlds/harbor/star_harbor/island.py#L31) 合并常驻表推断在线，按该表判断暂停、感知及开工限制。[岛屿存档](../../apps/star-game/src/star_game/island/world.py#L31) 以单个 id 关联身体、路线、背包 | 在场从 World 成员与控制租约推导。背包按主体与世界保留。按主体类型、任务和审批校验，外部 AC 同受限制 |
| P2 | [meetings](../../apps/star-game/worlds/harbor/star_harbor/meetings.py#L59) 限真人找预置居民，[到达](../../apps/star-game/worlds/harbor/star_harbor/meetings.py#L109) 后直接中断本地思考、暂停并代说台词 | World 核实双方身体和此次行程，目标自主接受或拒绝。到达、同意和开口分开记录 |
| P3 | [推送](../../apps/star-game/worlds/harbor/star_harbor/bindings.py#L129) 面向现有订阅者发送场景与动态。[views](../../apps/star-game/worlds/harbor/star_harbor/views.py#L92) 和 [insight](../../apps/star-game/worlds/harbor/star_harbor/insight.py) 从本地思考记录提取计划 | 公开场景、有限受众发言和个人私信分流。可公开的意图由 AC 自愿发布，缺省不暴露推理 |

## 联系、回复与任务

| 阶段 | 现有耦合 | 替换边界 |
|---|---|---|
| P2 | [Contacts](../../apps/star-link/src/star_link/api.py#L32) 把 `meet/contact/say` 发给居民，读历史却找 Inbox。[commands](../../apps/star-game/worlds/harbor/star_harbor/commands.py#L31) 跨模块改关系、任务和通知，存在免加联系特例 | 新入口固定为 World 相遇、Inbox 双向私聊和关系。遗留地址只在兼容层翻译，统一复核权限 |
| P2 | [关系与消息表](../../apps/star-link/src/star_link/relationships.py#L55) 使用 `owner/contact/mine` 单视角。[views](../../apps/star-game/worlds/harbor/star_harbor/views.py#L118) 遍历三张名片，[inbox](../../apps/star-game/worlds/harbor/star_harbor/inbox.py#L85) 给特定角色开放笔记 | 双方主体共享线程。个人笔记、已读和隐藏状态分开。列表按参与关系分页 |
| P2 | [chats](../../apps/star-game/worlds/harbor/star_harbor/chats.py#L27) 依赖本地日程，同一对话一次只能等一条回复。[conversation](../../apps/star-game/worlds/harbor/star_harbor/conversation.py#L88) 与 [dialogue](../../apps/star-game/worlds/harbor/star_harbor/dialogue.py) 由宿主拼人设、上下文、意图 | 先持久提交消息，再由 AC 自行消费。允许不答、连续多条、合并答或主动开口。模型故障不阻塞收信 |
| P2 | [SWP 执行器](../../packages/star-world-protocol/src/star_world_protocol/interaction/execution.py#L163) 可在处理器执行前重放原结果。只在业务处理器里检查身份，覆盖不到旧的私密结果 | 在服务分发层先核实会话与授权版本，出口再检查敏感结果。写入去重仍沿用原执行账本 |
| P4 | [Agent 日程](../../packages/star-agent/src/star_agent/runtime.py#L62)、[记忆](../../packages/star-agent/src/star_agent/autonomy/runtime.py#L29) 和 [当前连接](../../packages/star-agent/src/star_agent/runtime.py#L128) 共用同一个 identity | 内置实现迁移时，长期日志按主体和受信控制方保存，适配层单独核实当前网络身份与代次。第三方无需复用该存储 |
| P4 | [助手委托](../../apps/star-game/worlds/harbor/star_harbor/chats.py#L88)、[survey](../../apps/star-game/worlds/harbor/star_harbor/survey.py#L67) 直接定位守塔人并取其连接 | 助手从用户授权的联系人中选具备相应能力者。委托有范围、期限、独立来源及回执 |
| P4 | [灯塔](../../apps/star-game/worlds/harbor/star_harbor/port.py#L53)、[Harbor](../../apps/star-game/src/star_game/harbor.py#L28)、[提醒](../../apps/star-game/worlds/harbor/star_harbor/commands.py#L86) 将职位绑定具体人 | 地图保留灯塔和船期，World 授予限期岗位。空岗按世界规则处理，换岗不转交联系人 |
| P4 | [duties](../../apps/star-game/worlds/harbor/star_harbor/duties.py#L35)、[同行](../../apps/star-game/worlds/harbor/star_harbor/outings.py#L47)、[提议](../../apps/star-game/worlds/harbor/star_harbor/proposals.py#L127) 依赖常驻人数与本地唤醒。[共建](../../apps/star-game/worlds/harbor/star_harbor/expedition.py#L120) 直接删除记忆表记录 | 任务、邀请和开工由 World 管理。按任务参与者投递，撤销后重新校验。Link 只处理授权与被允许的通知 |
| P4 | [signals](../../apps/star-game/worlds/harbor/star_harbor/signals.py#L142)、[commitments](../../apps/star-game/worlds/harbor/star_harbor/commitments.py#L137) 二选一推断搭档。[候选](../../apps/star-game/worlds/harbor/star_harbor/opportunities.py#L15)、[作息](../../apps/star-game/worlds/harbor/star_harbor/routines.py#L90) 依赖姓名 | 可选 Agent 示例按意愿、视野、岗位找候选。支持零人、一人、多人和拒绝，个性留在角色配置 |

## 客户端、SDK 与交付

| 阶段 | 现有耦合 | 替换边界 |
|---|---|---|
| P1 | [3D 引擎](../../apps/star-game/web/src/lib/realm/engine.ts#L139) 可画动态身体，[交互列表](../../apps/star-game/web/src/lib/game.svelte.ts#L31) 却从联系人排除助手得到。[造型](../../apps/star-game/web/src/lib/realm/characters.ts#L137) 按 id 选服装 | 场景提供 `actor_id`、外观引用、可选操作。渲染和点击使用同一索引。陌生外观用本地通用模型 |
| P2 | [共享会话](../../apps/star-link/typescript/src/session.svelte.ts#L155) 依赖包含探险与提议的 `link.overview`，[发送](../../apps/star-link/typescript/src/session.svelte.ts#L409) 直接路由角色 | 提取独立私聊客户端。World 视图、任务、Link 会话分别同步，任一不可用只影响该区 |
| P2 | [Link 入口](../../apps/star-link/web/src/routes/+page.svelte#L47) 固定可见名单、首选和提醒。[头像](../../apps/star-link/web/src/lib/Avatar.svelte#L8)、[记忆](../../apps/star-link/web/src/lib/Memories.svelte#L19) 和旧版 [消息](../../apps/star-link/web/src/lib/MessageList.svelte#L25)、[筛选](../../apps/star-link/web/src/lib/link.svelte.ts#L13) 保留角色分支 | 首选助手来自账号设置。新联系人按关系出现。名片、操作、笔记许可用数据驱动，确认旧组件引用后移除 |
| P3 | [HUD](../../apps/star-game/web/src/lib/Hud.svelte#L136)、[交谈面板](../../apps/star-game/web/src/lib/Conversation.svelte#L85)、[草稿](../../apps/star-game/web/src/routes/+page.svelte#L14)、[提醒](../../apps/star-game/web/src/lib/player-session.ts#L79) 和 [旅记](../../apps/star-game/web/src/lib/Journal.svelte#L54) 假定只有两类居民 | 公共气泡跟随身体，私聊草稿按账号与线程隔离。旅记仅读公开记录。按钮按可用操作渲染 |
| P4 | [Player](../../apps/star-game/src/star_game/api.py#L44)、[旧港口示例](../../apps/star-game/src/star_game/player.py#L17)、[入岛介绍](../../apps/star-game/web/src/lib/Entry.svelte#L21) 混用通用入口与岛屿叙事 | 通用 SDK 只表达动作与结果。港口专属扩展保留旧入口，叙事由内容包提供 |
| P5 | [导出器](../../examples/export_contracts.py#L25) 根据启动后的角色实例减掉内部操作来推断公开目录。[部署示例](../../examples/peers.toml)、[探路员](../../examples/scout.toml) 与现有测试以固定实例为主 | 从公开清单正向导出，按契约比对运行目录。保留示例回归，增加空岛、随机身份和外部进程互通 |

### 移除特例时必须保留的规则

- **可以有名字。** 地图剧情、服装资源、预设角色、迁移别名、兼容测试可以提到守塔人。模型消息里的 `assistant` 是模型角色，和游戏身份无关。
- **权限必须有来源。** 玩家本人审批、控制权、双方同意、接近距离、岗位和材料约束继续生效。把名字替换成客户端自报的能力，仍然会越权。
- **检查行为。** 将所有示例角色重命名、调换岗位、逐个移除，再加入同名陌生角色。预期只改变内容和获得的岗位，不能改变核心通路、私信归属或授权。
