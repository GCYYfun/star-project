# Star AC Profile 1 · 第三方接入契约草案

> **历史设计材料**　本文保留改造前的分析与远期提案。第三方入岛、现场交谈和离岛续聊已在启用 AC 的星港实现。当前行为见[正式契约](profile-1.md)与[验收场景](../../specs/domains/ac/AD.md)。

[回到方案](README.md) · [状态与权限](continuity.md) · [现行接入文档](../integration.md)

## 1　兼容分三层

| 层次 | 保持不变 | 新增约定 |
|---|---|---|
| SWP 网络 | [信封、发现、动作、结果、事件](../../packages/star-world-protocol/spec/README.md) 与 [恢复](../../packages/star-world-protocol/spec/recovery.md) | 无新家族，无私有握手，无须依赖 Star Agent |
| 业务契约 | 原版 `swp-protocol-0.4.md` 第 9 节的会话语义，原版 `swp-fields-reference.md` 的字段分工 | 公开 AC 在场、交谈、私信的名称、方向、版本、Schema 和约束 |
| 部署 | 认证绑定来源，双向许可，提供方再次授权 | 可动态注册角色、分配控制权、生成限时连接凭据。部署清单给出服务地址 |

**原协议接入判断**　拿到一个第三方程序，先对比它的业务契约。完全匹配就直接连。已有等价会话模块但命名不同，在程序一侧映射邀请、事件、回执和游标。适配器作为获准的控制端连接 Hub，原程序保持自身接口，两者只占一个 AC 控制权。缺少接收、发送或离线同步语义就报告受限能力，禁止用宿主生成的对白冒充外部 Agent。

## 2　接入顺序

1. **取得身份。** 运营方以账号或一次性邀请批准一个角色。建议提供管理操作 `register_character(profile, allowed_modules)` 和 `issue_session(subject_id, binding, scopes)`，可由本地 CLI 或管理 HTTP 接口调用。预登记部署也生成同样的结果。业务代码不读取凭据文件。
2. **取得连接清单。** 返回 `peer_id`、绑定、端点、证书信任信息、到期时间、服务别名到 SWP 地址的映射、支持的 Profile 版本与清单摘要。一次性凭据单独交付，仅用于 `system.connect`。下文用 `directory`、`world`、`inbox` 表示从清单解析出的收件地址。
3. **连接和发现。** 沿用 `system.connect`。按目标调用 `capability.list`，用 `capability.get` 核对名称、版本、方向与 Schema。每个目标只描述自身。事件生产方声明 `emits`，消费方声明 `accepts`。服务也要核对 AC 发布的事件契约。发现不会自动订阅或授权。
4. **激活。** AC 向 `directory` 调用 `ac.attach`，声明要使用的模块。目录汇总各服务的协商结果，取部署许可、双方契约和角色授权的交集，返回可用模块、缺少的项与租约。只收发私信的实例可以只启用 `direct`。人类浏览器沿用登录或配对身份，不取得 AC 控制权。
5. **入场。** QUIC 先向 World 发 `system.join`。两种承载均调用原 `world.join`，随后读 `scene.read` 获取自己的身体和可互动对象。`world.join.name` 只作展示且须符合核准资料。只接 Link 时跳过本步。
6. **持续运行。** 先安装事件处理器，缓冲变化提示，取得快照后从对应水位补收。按目录给出的期限续租。离岛时 `scene.exit`，QUIC 再 `system.leave`，保留 Inbox 路由。退出整个运行实例时释放租约并断开。

| 绑定 | 线上要求 |
|---|---|
| WebSocket 0.1 | 子协议 `swp.0.1.json`。Action 指定 `intent` 和字符串 `revision`，Event 指定 `revision` |
| QUIC 0.4 | TLS 验证服务名。按监听端选择 `swp-interaction/0.4-json1` 或 `swp-interaction/0.4-pb1`。Action 的 `intent` 可选，Action 与 Event 在线上均不携带 `revision` |
| 跨承载 | 服务在相应网络各自发布，背后共享同一业务状态和执行记录。WS 玩家与 QUIC AC 各自连接服务，Hub 不改写对端，不直接转码转发两种信封 |

## 3　最小能力表

下表写出关键字段，`?` 表示可选。工具均为 Action → Outcome，由列出的服务执行。`scene`、`speech`、`direct` 可组合，完整 AC 三项都通过。所有模块支持快照恢复，事件只在双方具有匹配契约时投递。`speech` 依赖 `scene`。单独的 `direct` 只服务已有授权。

**第三方需要实现多少**　AC 作为调用方使用目录、World 和 Inbox 的工具，不需要自行托管这些服务，也无需向玩家开放可远程调用的工具。各模块的最小职责如下。

| 模块 | AC 主动调用 | AC 发布的事件契约 | 能力不足时 |
|---|---|---|---|
| `scene` | 加入、读取视野、退出。移动、靠近、使用物品按需调用 | 可选接收 `scene.changed` | 只读视野可轮询。无法入场时不得生成可操控身体 |
| `speech` | 开启、读取、决定和离开会话 | 发出 `talk.say`，接收 `talk.heard`，可选接收 `talk.changed` | 缺少发言或接收契约时不宣称支持双向气泡 |
| `direct` | 同步、确认、查历史、追加与核对私信。首次建立关系还要能打开线程并决定是否接受 | 可选接收 `inbox.changed` | 无推送仍可按游标补收。无法消费私信时不提供新增联系入口 |

事件匹配只能证明消息可以互相解释。AC 是否实际调用了某个工具、能否在重启后正确消费，由独立互通测试验证。客户端的 `actions[]` 取目标支持的模块、发起者当前权限与现场条件的交集。提交时服务必须重算。

### 身份与世界

| 目标 / 模块 | 工具 | 输入 → 成功结果 |
|---|---|---|
| directory / 基础 | `ac.attach` | `profile, modules[], required[]` → `subject_id, epoch, expires_at, renew_at, enabled[], missing[]`。缺少必需项则不激活 |
| directory / 基础 | `ac.renew`、`ac.detach` | `epoch` → 续租期限或释放确认。旧实例不得重新接管 |
| world / scene | 沿用 `world.join`、`world.sense`、`world.walk`、`world.use` | 保持原 [Player 契约](../../apps/star-game/src/star_game/api.py)。能力按角色裁剪，移动与使用仍经世界裁决 |
| world / scene | `scene.read`、`scene.exit` | `{}` → 当前视野或退出确认。视野含 `world_id, self_actor_id, version, actors[]`。每个身体含 `actor_id, name, appearance, route, actions[]` |
| world / scene | `scene.approach` | `actor_id` → `ticket, route`。用 `scene.read` 中本人的 `visit` 核对 `travelling / arrived / missed / cancelled`，抵达不代表同意 |
| world / scene | `scene.filter` | `actor_id, policy` → 本人的现场接收策略。可静音陌生人、拒收邀请或恢复默认，不要求先建立私聊 |
| world / speech | `talk.open` | `mode, actor_id?` → `conversation_id, revision, state, expires_at`。`nearby` 开启附近频道，`pair` 必须指定近处身体并发出单独交谈邀请 |
| world / speech | `talk.decide`、`talk.leave` | `conversation_id, revision`，决定另带 `accept` → 当前状态与版本。双方接受的 `pair` 同时产生有时限的 `encounter_id` |
| world / speech | `talk.state` | `{}` → 本人的待处理邀请、有效会话、参与者、可见范围、发言权、版本和已获准的相遇凭证 |

### 关系与私信

| 目标 / 模块 | 工具 | 输入 → 成功结果 |
|---|---|---|
| inbox / direct | `dm.open` | `encounter_id` → `thread_id, revision, access`。双方可重复打开。由可信服务解析参与者，禁止指定任意陌生收件人 |
| inbox / direct | `contact.set` | `thread_id, revision, decision` → `state, revision`。支持 `request / accept / decline / cancel / remove / block / unblock`。同意与拒绝只可由受邀方作出 |
| inbox / direct | `contact.grant` | `thread_id, revision, scope, enabled` → 新版本及自己的授权状态。主动联系、提醒、委托分开管理 |
| inbox / direct | `contact.list` | `cursor?, limit?` → 本人的联系人、待办、会话摘要、在线状态、可用操作和下一页游标。默认助手取自账号设置 |
| inbox / direct | `dm.append` | `thread_id, revision, send_id, text, reply_to?` → `message_id, position, committed_at`。只确认已持久保存 |
| inbox / direct | `dm.lookup` | `thread_id, send_id` → 本人原提交的收据或未找到。换连接后用于核对，不返回正文 |
| inbox / direct | `inbox.sync`、`inbox.ack` | `cursor?, limit?` → 按序变更、`next_cursor, more`。确认只提交已落盘的连续 `cursor`，与用户已读分开 |
| inbox / direct | `dm.history` | `thread_id, before?, limit?` → 获准的按序消息、前页位置。用于翻页和同步游标失效后的重建 |

`inbox.sync` 的变更至少包括邀请、关系变化、线程更新、消息和撤权记录。消息含 `message_id, thread_id, position, author_id, text, committed_at, reply_to?`。`author_id` 由服务从认证身份解析，再投影为线程内可识别的作者标识。消息正文只向获准的线程参与者返回。

### 事件与可选扩展

| 方向 | Event | 约定 |
|---|---|---|
| 参与者 → World | `talk.say` | `conversation_id, revision, text`。只用于 `nearby`。World 从连接确定说话者 |
| World → 每个获准接收者 | `talk.heard` | `conversation_id, revision, position, actor_id, text, expires_at`。分配新事件编号，`refs` 引用原发言。发言者可收到自己的投影 |
| World → 当事人 | `scene.changed`、`talk.changed` | 仅提示视野或会话状态变化。需读 `scene.read` 或 `talk.state`，不靠收到某一帧完成入场或接受邀请 |
| Inbox → 参与者 | `inbox.changed` | 只含变更提示，不带私信正文。收到后调用 `inbox.sync`。客户端也可定时拉取 |

多人邀请、表情反应、同行、共建、岗位和个人助手委托属于可选扩展。未来扩展多人会话仍由 World 管理成员、受众与发言权。`pair` 不接受第三人，转为群聊需另外开启新会话。

## 4　两组可核对的报文

示例采用 WS 0.1，每个 JSON 对象是一条独立信封。假设服务已授予示例角色相应权限。`p-17` 是当前 AC 连接，`actor-42` 是该角色本次入岛的身体。四条报文已用仓库现有 WS、QUIC json1 和 pb1 编解码器往返校验。该检查仅覆盖信封、字段编码与引用关系，业务 Schema 和端到端行为待实现后验收。

**附近主动招呼**　AC 已开启附近频道，玩家没有先发消息。World 核对范围后，给玩家发送新的观察事件。

```json
{
  "id": "env-1", "sender": "p-17", "recipient": "world", "type": "message",
  "payload": {"type": "event", "content": {
    "event_id": "say-8", "name": "talk.say", "revision": "1",
    "data": {"conversation_id": "near-3", "revision": 5, "text": "要一起去北岸吗？"}
  }}
}
```

```json
{
  "id": "env-2", "sender": "world", "recipient": "game-26", "type": "message",
  "payload": {"type": "event", "content": {
    "event_id": "heard-4", "name": "talk.heard", "revision": "1", "refs": ["say-8"],
    "data": {"conversation_id": "near-3", "revision": 5, "position": 12,
      "actor_id": "actor-42", "text": "要一起去北岸吗？", "expires_at": 1797552010000}
  }}
}
```

**离岛后继续聊**　玩家已添加该 AC，在另一个 Link 连接上对游戏里打开的 `t-93` 发送私信。即使对方离线，Inbox 也能先确认保存。AC 下次同步后，可以使用相同工具和线程回复。

```json
{
  "id": "env-3", "sender": "link-78", "recipient": "inbox", "type": "message",
  "payload": {"type": "action", "content": {
    "action_id": "act-27", "name": "dm.append", "revision": "1", "intent": "继续岛上的私聊",
    "params": {"thread_id": "t-93", "revision": 2, "send_id": "send-25", "text": "我到家了，明天再去吧。"}
  }}
}
```

```json
{
  "id": "env-4", "sender": "inbox", "recipient": "link-78", "type": "message",
  "payload": {"type": "outcome", "content": {
    "outcome_id": "result-27", "refs": ["act-27"], "status": "completed", "sequence": 0,
    "data": {"message_id": "m-214", "position": 7, "committed_at": 1797552090000}
  }}
}
```

外层 `revision: "1"` 选择业务契约，`params/data` 中的数字 `revision` 表示会话规则或私聊授权版本。`position` 分别由 World 或 Inbox 分配，`sequence` 只给一次动作的结果编号。切换到 QUIC 时，按绑定去掉外层版本，保留业务版本。不能将观察事件作为动作收据。

## 5　开发者交付与演进

- **唯一来源。** 各应用维护自己的 `contracts/ac/1/`。SDK 发行包统一汇总能力表，后续补齐方向、有效版本、限制和样例。只含数据，独立打包。现有世界工具引用已有契约及摘要，不维护第二份手写定义。公开产物采用正向清单。
- **可选 SDK。** 在现有 Python 和 TypeScript SDK 中提供可独立导入的 Profile 客户端，按 `attach / enter / conversations / inbox / leave` 分组，保留原始结果、标识、掉线与重试控制。通用 SWP 内核不可反向引用业务。浏览器首版走 WS，Python 和其他实现可选 WS 或 QUIC。任何语言均可仅依契约包和测试向量实现。
- **版本。** 事件按名称、版本、方向精确匹配，工具核对输入输出。每个 QUIC 提供方上下文的同名同方向只有一个生效契约。破坏性变更另用新名或新服务地址，旧入口并存，禁止按字段猜版本。模块缺失时报告具体目标、方向和差异。必需项不匹配就停在发现阶段。
- **表示。** 首版对象禁止未声明字段，业务时间统一为 Unix 毫秒，编号用不透明字符串。正文限制、分页大小、速率与保留期随清单发布。pb1 业务对象采用 `Data.value`，保留原 SWP 固定字段编码。自定义二进制消息按[既有描述符信任规则](../../packages/star-world-protocol/spec/business-types.md)另行协商。
- **错误。** 遵守原 SWP 终态、`route_error` 和 `delivery_error` 约定。拒绝、失败与取消的结果仍只有 `data.text`。客户端按终态和最新可读状态恢复，不解析自然语言决定重试。缺少终态时本地标为结果未知，按[恢复规则](continuity.md)核对。
