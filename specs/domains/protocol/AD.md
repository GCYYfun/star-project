---
id: AD-PROTOCOL
title: Star World Protocol
status: active
decisions: [ADR-PROTOCOL-0001, ADR-PROTOCOL-0002, ADR-PROTOCOL-0003, ADR-PROTOCOL-0004, ADR-PROTOCOL-0005, ADR-PROTOCOL-0006, ADR-PROTOCOL-0007, ADR-PROTOCOL-0008, ADR-TESTING-0001]
depends_on: []
---

# Star World Protocol 架构设计

[交互式架构图](architecture.html) · [运行时架构](#运行时架构) · [模块划分与依赖](#模块划分与依赖) · [目录结构](#目录结构) · [写入与恢复时序](#写入与恢复时序) · [验收](#验收) · [规范索引](../../index.md)

## 目的与边界

Star World Protocol（SWP）让独立实现的 Human、Agent、World 和其他服务仅凭公开契约就能发现能力、双向调用、接收事件，并在连接中断后核对动作结果。更换兼容的客户端或承载时，同一业务动作的授权边界、可观察效果和终态含义保持一致。

| 参与方 | 负责的事实与承诺 |
| --- | --- |
| SWP | 消息和能力契约、承载绑定、会话与路由规则、动作结果、重放和独立观测。Python 与 TypeScript SDK 在各自支持的绑定上遵守同一语义。 |
| 部署方与 Gateway | 提供端点、身份凭据、信任配置、路由许可及撤销策略。SWP Router 依据这些授权转发。 |
| 业务提供方 | 定义工具、事件、业务权限、领域状态与副作用。World 裁决成员资格。长期角色、联系人和会话内容由相应业务模块管理。 |
| 调用方与宿主 | 选择兼容契约，保存需恢复的动作标识与正文，核对未知结果，重建订阅和业务上下文。 |

SWP 可独立于 Star Space 的应用与模型运行。旧版的本地邮箱、跨集群恢复、远程调试执行和任意协议间转码均在范围外。

## 运行时架构

一次工具调用经过 Router，执行和回执留在提供方。运行状态走另一条独立认证的连接。图中双向箭头表示消息往来，同一对端可以同时扮演调用方与提供方。

```mermaid
flowchart LR
    subgraph interaction["交互 · WS 或 QUIC"]
        direction LR
        C["调用方 SDK"] <-->|发现与调用| R["Router<br/>身份绑定与双向许可"]
        R <-->|同一协议绑定| P["提供方 SDK<br/>授权与执行"]
        P <-->|原子工具| L[("领域数据与回执")]
    end
    subgraph observation["观测 · 独立 QUIC"]
        direction LR
        V["观察者"] <-->|查询与订阅| K["Collector<br/>按实例授权"]
        K <-->|上报与现场快照| T["运行实例"]
    end
```

**交互路径**中，Gateway 装配接入策略和监听端点，Router 根据绑定关系转发消息。提供方校验业务权限、调用工具并返回结果。混合部署可以让同一个 World 在不同连接上提供能力，共享权威状态的责任归 World。

**观测路径**中，Collector 维护有界的记录和当前订阅。读取新快照时，它向实例所属的连接发起反向请求。交互凭据不自动赋予观测权限，观测服务中断也不能改变已提交的业务结果。

## 模块划分与依赖

下图展示 Python 对端的主要静态依赖，箭头从使用方指向依赖方。两种客户端共享交互语义。路由、观测与 TypeScript 客户端的边界见下表。

```mermaid
flowchart TB
    Roles["角色客户端工厂"] --> WS["WebSocket Client"]
    Roles --> QUIC["QUIC Client"]
    WS --> Peer["Interaction<br/>会话与消息分派"]
    QUIC --> Peer
    Typed["Operation · Topic"] --> Peer
    Peer --> Call["ActionCall<br/>调用方结果排序"]
    Peer --> Exec["Executor<br/>提供方执行与重放"]
    Call --> Contracts["契约校验"]
    Exec --> Contracts
    Exec --> Replay["Replay<br/>流式历史"]
```

| 组件与源码入口 | 职责和状态归属 | 边界 |
| --- | --- | --- |
| [角色客户端](../../../packages/star-world-protocol/src/star_world_protocol/clients.py) · [Connector](../../../packages/star-world-protocol/src/star_world_protocol/connector.py) | 按端点建立客户端。Connector 管理当前会话、清理与重试预算。 | 由宿主提供新凭据、重建订阅并决定是否重投动作。 |
| [强类型接口](../../../packages/star-world-protocol/src/star_world_protocol/typed.py) · [能力目录](../../../packages/star-world-protocol/src/star_world_protocol/interaction/capabilities.py) | 将领域类型映射成工具与事件契约。目录保存本地声明并按对端和版本识别远端契约。 | 业务方定义内容和授权条件。传输实现不依赖具体领域类型。 |
| [Interaction](../../../packages/star-world-protocol/src/star_world_protocol/interaction/peer.py) · [ActionCall](../../../packages/star-world-protocol/src/star_world_protocol/interaction/calls.py) | 按对端和编号关联请求、在途动作和结果，分派事件。调用方维护已见序号与待确认结果。 | 会话消失后不能凭本地等待状态推断远端是否执行。 |
| [Executor](../../../packages/star-world-protocol/src/star_world_protocol/interaction/execution.py) · [Replay](../../../packages/star-world-protocol/src/star_world_protocol/interaction/history.py) | 提供方按执行键查重。流式工具保存有界历史，原子工具使用与领域写入同一事务的回执账本。 | 重放受执行器和账本的保存范围约束。需限制回执读取时，在查账前检查[当前授权](../../../packages/star-world-protocol/src/star_world_protocol/interaction/authorized.py)。 |
| [Router](../../../packages/star-world-protocol/src/star_world_protocol/interaction/routing.py) | 保存在线绑定，核对实际来源、双方许可与协议兼容性。 | [WS 服务适配](../../../apps/star-gateway/src/star_gateway/router.py)归 Gateway，[QUIC 服务适配](../../../packages/star-world-protocol/src/star_world_protocol/quic/server.py)由 SWP 提供。Router 不持有工具执行历史。 |
| [WebSocket](../../../packages/star-world-protocol/src/star_world_protocol/websocket.py) · [QUIC](../../../packages/star-world-protocol/src/star_world_protocol/quic/client.py) | 分别处理文本信封与 QUIC 流。QUIC 的[编码绑定](../../../packages/star-world-protocol/src/star_world_protocol/quic/encoding.py)按连接选择 json1 或 pb1。 | 两端都向交互层交付相同含义的消息。成员资格是 QUIC World 的可选能力。 |
| [Observer 与 Collector](../../../packages/star-world-protocol/src/star_world_protocol/quic/observation.py) | 管理实例授权、日志、订阅与现场快照请求。 | 复用 QUIC 传输与编码，权限和业务动作账本相互独立。 |
| [TypeScript Connection](../../../packages/star-world-protocol/typescript/src/index.ts) | 实现 WS 双工会话、能力校验和短期执行历史。与 Python 共享消息 Schema。 | 不依赖 Python 运行时。持久写入由具备持久化能力的服务承担。 |

## 目录结构

以下路径相对于 [`packages/star-world-protocol/`](../../../packages/star-world-protocol/)。目录树用于定位现有实现。文件拆分可以调整，重构时应保留上面的职责边界与依赖方向。

```text
star-world-protocol/
├── spec/                        接入、恢复、pb1 和业务类型规范
├── src/star_world_protocol/
│   ├── __init__.py              Python 公共接口
│   ├── clients.py               Human、Agent、World 的连接入口
│   ├── connector.py             常驻连接生命周期
│   ├── typed.py                 Operation、Topic 与强类型回执
│   ├── events.py                Payload 与本地信封
│   ├── schemas.py               消息和能力目录 Schema 的公开入口
│   ├── swp.schema.json          Python 与 TypeScript 共用的消息定义
│   ├── interaction/             契约、会话、路由、执行与重放
│   ├── websocket.py             WS 0.1 客户端
│   ├── quic/                    QUIC 0.4 交互、观测与流管理
│   │   ├── json1.py             JSON 绑定
│   │   └── pb1/                 Protobuf 绑定、字段表与业务类型
│   └── mailbox/                 独立的旧版本地邮箱
├── typescript/
│   ├── src/                     @star/swp 的会话、契约、执行与编解码
│   └── tests/                   TypeScript 协议测试
└── tests/                       Python 协议和承载测试
```

跨包、跨进程与跨语言的验证位于仓库根目录的 [tests/](../../../tests/)。修改正式报文时，同时核对发布的契约和两端的解释，见 A8、A9、A11。

## 写入与恢复时序

以原子工具存入物资为例。假设调用方仍获授权，提供方保有原账本，且重投发生在回执保留期内。图中省略两次发送都会经过的 Router，突出连接与持久状态各自的生命周期。

```mermaid
sequenceDiagram
    participant App as 调用方应用
    participant SDK as 调用方 SDK
    participant Exec as 提供方执行器
    participant DB as 领域数据与回执
    App->>SDK: 存入 3 份物资，动作 A
    SDK->>Exec: 信封 E1，动作 A
    Exec->>DB: 同一事务写入物资和终态 R
    DB-->>Exec: 提交成功
    Exec--xSDK: 返回 R 时断线
    SDK-->>App: 结果未知
    Note over App,SDK: 以原身份重连并重新发现能力
    App->>SDK: 用原编号 A 和原正文核对
    SDK->>Exec: 新信封 E2，仍是动作 A
    Exec->>DB: 按来源、目标和 A 核对回执
    DB-->>Exec: 原终态 R
    Exec-->>SDK: 重放 R
    SDK-->>App: 已完成，物资仅增加 3 份
```

**提交点决定恢复方式。** 若提交前发现结果无法编码，领域变更回滚。若提交后回执丢失，重投只读取原终态。身份或保留窗口变化后应先读取权威事实。对应 B3、B5、I3 与验收 A5、A6。

## 领域概念

| 概念 | 关联规则与生命周期 |
| --- | --- |
| 对端与连接 | 网络身份区分大小写。同一 Router 同时只接受该身份的一条有效绑定。连接结束后，身份能否再次接入取决于部署授权。 |
| 信封 `id` | 标识一次发送。每次重投使用新编号。路由诊断通过 `related_envelope_id` 指向这次发送。 |
| 请求 `request_id` | 应答来自原目标，收发方互换，消息家族与请求编号一致。`output` 和 `error` 恰有一个。 |
| 能力 | 由提供者、种类、名称和 `revision` 确定。事件还区分声明方的 `emits` 与 `accepts`。 |
| 动作 `action_id` | 来源、目标与动作编号共同标识一次逻辑执行。同一执行的工具、版本、参数与意图保持一致。 |
| 结果 `outcome_id` | 标识一条进度或终态。`refs` 仅指向一个动作，`sequence` 表达该动作内的顺序。 |
| 事件 `event_id` | 来源与事件编号共同标识通知。可选的 `refs` 只表达关联，须非空、无重复且不自引。 |

## 公开契约

| 绑定 | 接入与能力版本 | 可用接口 |
| --- | --- | --- |
| WebSocket 0.1 · `swp.0.1.json` | `system.connect` 绑定身份并确认 0.1。每条文本消息一份 JSON 信封。动作携带意图和版本，事件携带版本。世界成员关系由应用契约定义。 | Python `websocket.Client`（亦为 `Client`）与 TypeScript [`@star/swp`](../../../packages/star-world-protocol/typescript/README.md) 均能调用和提供工具、收发事件。 |
| QUIC Interaction 0.4 · `json1` / `pb1` | `system.connect` 提交支持版本、客户端信息及凭据，确认 0.4。动作意图可选。动作和事件在线上省略版本，每个种类、名称和方向只能有一个生效版本。 | Python `quic.Client` 支持双工交互及对 World 的 `system.join` 和 `system.leave`。 |
| QUIC Observability 0.4 · `json1` / `pb1` | 独立连接通过 `observe.authenticate` 认证，按来源实例和操作授权。 | Python `quic.Observer` 与 `quic.Collector` 支持日志、订阅、状态通知及只读快照。 |

QUIC 校验证书与服务名。连接建立前选定交互或观测 ALPN 及编码。每条连接有一个双向 CONTROL，每个公共请求有独立的双向 EXCHANGE，业务消息与通知使用单向 DELIVERY。帧边界、流方向、握手字段和完整 ALPN 见[承载差异](../../../packages/star-world-protocol/spec/README.md)。

## 预期行为

### B1 接入与路由

端点只描述公开地址和协议。凭据与信任材料由调用方另行提供。Human、Agent、World 都能在一条交互连接上同时调用和提供能力，角色名本身不授予权限。

Router 只接受来自当前绑定的发送者。目标须在线、双方互相许可且协议绑定相同。混合部署通过多条连接共享应用事实，各线路独立授权。启用成员管理的 QUIC World 对重复加入或离开保持幂等，未加入者的世界动作被拒绝。断开连接与退出世界是两个独立事件。

### B2 能力发现与契约校验

按 [ADR-PROTOCOL-0008](adrs/ADR-0008.md)，可选择持续观察同一可见目录，见 B15。`capability.list` 返回工具和事件目录，`capability.get` 按完整选择条件获取单项契约。已知的同一版本不得悄然改变定义。收发双方校验工具输入、更新、结果和事件数据。工具进度可声明增量或快照。未声明业务输出、更新或事件结构时，数据仅含非空 `text`。

JSON 业务契约使用根类型为对象的 JSON Schema Draft 2020-12，校验不依赖在线取回引用。Python 的 `Operation` 和 `Topic` 与通用接口共享相同契约。例如 `tide.read.v1` 对应名称 `tide.read` 和版本 `1`。强类型调用能区分已知的非成功终态与尚未确认的结果。

### B3 动作执行与结果

提供方校验输入并裁决权限。动作可直接终结，也可先发送受理和进度。结果按序号从 0 连续交付。同一序号的重放必须保留结果编号、内容和数据类型。先到达的终态只有在前序结果全部核对后才能对调用方生效。只有 `completed` 表示成功。`rejected`、`failed` 和 `cancelled` 均携带非空文本说明。

有重放记录时，同键同正文返回已有结果，进行中的重复提交不会再次启动处理。同键改动正文构成冲突。对受限回执，提供方仍须核对当前读取权限。

### B4 事件

发送者声明 `emits`，接收者声明 `accepts`，双方对相同名称、版本和数据表示达成一致。接收方在去重窗口内只交付一次同源、同编号、同内容的事件，同编号异内容构成冲突。事件没有业务确认。需要可核对交付结果的操作使用动作与终态。

### B5 断线与恢复

常驻连接服务在临时故障后按退避策略和重试预算重建连接。前一会话处理器退出后下一会话才能开始。明确的认证拒绝、协议错误、业务异常和取消向上层报告。新会话重新认证、发现能力，并按需重新加入世界、恢复订阅和读取事实。

连接器不自动重发写入。调用方遇到未知结果时，在同一身份、目标和有效重放窗口内，以原动作编号和原正文核对。身份变化或超出窗口后，先向权威服务查询事实，避免重复产生副作用。

### B6 独立观测

日志写入、读取、运行实例归属与快照查询分别授权。`records` 通知单向上报，`telemetry.upload` 只确认缓冲区接收。订阅随连接结束，慢读者可能丢失批次，能查看丢弃计数。

`runtime.state` 只代表当前连接最近上报的公开状态，断开后失效。新的 `runtime.snapshot` 请求须由目标实例在绑定的连接上现场回答。离线、连接更换、超时或没有授权时明确失败。窗口内同一观察者重放相同请求可获得原答复，读取新状态须换请求编号。状态不得包含凭据或对话内容。

### B7 跨语言互操作

第三方可独立使用消息与能力目录 Schema、固定消息的 Protobuf 定义、描述符、方法映射和样例报文。成功应答的 pb1 类型由原请求确定。跨语言重编码以字段含义和存在性为准。

在 pb1 中，显式声明 JSON Schema 的业务值采用 `Data.value`。缺省文本与受理、拒绝、失败、取消的说明采用 `Data.protobuf` 中的 `TextData`。原生业务类型由全限定消息名及描述符集的 SHA-256 摘要确定，须已安装或经预授权从指定提供者的精确 `get` 应答取得。仅列出类型不足以解码。缺失或不匹配的类型不能进入业务执行，两种表示不得相互回退。

### B8 四终端教学示例

[示例目录](../../../examples/swp/README.md)中的 `hub_demo.py`、`world_client_demo.py`、`agent_client_demo.py`、`human_client_demo.py` 可按顺序独立启动。仅此示例采用下述业务约定。连接和加入沿用 B1，双向协商复用 B2，`world.negotiate` 是示例工具。

```mermaid
sequenceDiagram
    participant R as Hub
    participant W as World
    participant A as Agent
    participant H as Human
    W->>R: system.connect
    A->>R: system.connect
    Note over W,H: 以下对端消息均经 Hub 路由
    A->>W: system.join 和 capability.watch
    A->>W: world.negotiate
    W->>A: capability.watch 核对事件和对话工具
    W-->>A: 确认协商
    H->>R: system.connect
    H->>W: system.join 和 capability.watch
    H->>W: world.negotiate
    W->>H: capability.watch 核对事件
    W-->>H: 确认协商
    H->>W: 远处尝试查询交谈工具
    W-->>H: capability_not_found
    H->>W: 走近灯塔
    W-->>H: capability.changed 新增工具和事件
    H->>W: 近处请求交谈
    W->>A: 转交请求
    A->>W: 调整信标
    W-->>A: beacon.changed
    W-->>H: beacon.changed
    A-->>W: 答复
    W-->>H: 转交答复
```

双方核对所需契约后才开放场景交互。World 持有位置、信标和已协商成员，按当前距离决定可见信息、对话和事件接收者。远处看不见成员或亮度，接近后先见轮廓，再看见附近成员和亮度。离开范围后新请求和新事件立即受限，离开世界后清除该成员的协商状态。Hub 的路由许可在移动前后保持不变。Agent 只接受 World 转交的对话，World 只接受 Agent 的远程点灯操作。

### B9 网页观察四个示例进程

依据 [ADR-PROTOCOL-0002](adrs/ADR-0002.md)，[本机演示入口](../../../examples/swp/web_demo.py)负责四个进程的启停与命令输入，[网页](../../../examples/swp/terminals.html)按角色并列显示输出。同一步的终端记录可一起查看。暂停阻止下一步自动执行。回看和离线播放只读取已有记录。重新运行使用新的隔离状态，关闭页面释放该页的子进程。

网页只提供演示控制和 World、Agent、Human 示例命令，接入凭据留在本机对应进程。四个角色仍使用 B8 的 QUIC JSON，网页看到的汇总信息不参与 World 裁决。

### B10 按消息查看示例报文

依据 [ADR-PROTOCOL-0003](adrs/ADR-0003.md)，选择一条有协议对应关系的记录，可查看本轮 Hub 观察到的 QUIC JSON 应用层信封。观察默认关闭。启用时在信封副本离开 Hub 前移除连接凭据，原报文和路由语义不变。展示按 Hub 观察顺序排列，用双端身份、消息家族和 `request_id` 配对应答，用动作编号和 `refs` 配对结果。长契约默认折叠。历史和离线回看使用同一份脱敏记录。

观察台须能区分 `system.join` 的身份类型和世界介绍、两个方向的 `capability.watch`、`world.negotiate` 的申请与确认。反向能力查询出现在申请与确认之间。启动提示和帮助信息没有对应的协议报文。

### B11 四端消息时序图的信封视角

依据 [ADR-PROTOCOL-0004](adrs/ADR-0004.md)，[时序图](../../../examples/swp/sequence.js)与四终端共享演示进度。可查看截至当前步骤的消息或单步消息。Hub、World、Agent、Human 各有一条生命线。按 B10 的观察顺序自上而下为每个信封画一条从发送方指向接收方的箭头，区分请求与动作、应答与结果、单向事件。Hub 的协议身份为 `router`。代转、启动提示和帮助信息不增加箭头。

点击任一消息可暂停并查看该信封的脱敏 JSON。切换视图、筛选、查看关联消息和回放不会发送业务指令。离线查看保留相同的顺序和对应关系。

### B12 Hub 转发路径与双方收到的契约

依据 [ADR-PROTOCOL-0005](adrs/ADR-0005.md)，时序图默认显示转发路径。Hub 是三个客户端各自的 QUIC 对端。`system.connect` 请求在 Hub 结束，应答从 Hub 发出。转发时，Hub 收到有效信封和向对端连接写出信封分别可观察。两段对应同一份信封，保留原始身份与编号。写出仅说明本地写入成功。信封视角见 B11。

```mermaid
sequenceDiagram
    participant W as World
    participant R as Hub
    participant A as Agent
    A->>R: 05 capability.watch
    R->>W: 转发查询
    W-->>R: 06 World 目录
    R-->>A: 原样转发
    Note over A: 发现工具和 World 发布的事件
    A->>R: 07 world.negotiate
    R->>W: 转发申请
    W->>R: 08 capability.watch
    R->>A: 转发反查
    A-->>R: 09 Agent 目录
    R-->>W: 原样转发
    Note over W: 发现 guide.reply 和事件接收声明
    W-->>R: 10 确认订阅与位置
    R-->>A: 原样转发
```

每侧收到的能力取自对方返回的目录。工具标明名称、版本和输入输出契约，事件标明发布或接收方向、版本及数据契约。Human 的工具列表为空。核对标记只来自接收进程的实际校验，与信封分开保存。目录发现不授予执行权限。订阅确认取自 `world.negotiate` 成功结果。离线文件保留路径及双方的依据。

### B13 按身份和位置发现能力

依据 [ADR-PROTOCOL-0006](adrs/ADR-0006.md) 和 [ADR-PROTOCOL-0007](adrs/ADR-0007.md)，Python 提供方可按已绑定的请求方筛选目录。未启用时仍返回已注册契约。新请求的 `capability.list` 和 `capability.get` 遵守同一可见范围，隐藏项与未知项均返回 `capability_not_found`。已知契约保持 B2 的版本约束。缓存、重放和历史回看不能代替新查询或执行授权。

四终端示例中，未加入者看不到 World 契约。初始位置由 World 指定。已加入者均可发现 `world.negotiate` v4 和 `world.move`。其余公开条件独立判断。

| 可见条件 | 额外公开的契约 |
| --- | --- |
| Agent | 工具 `beacon.light`，仅向导可直接调光 |
| Human | 工具 `world.inspect` |
| Human 距灯塔不超过 4 格 | 工具 `beacon.locate`，只返回距离与方位 |
| Human 与已协商 Agent 相距不超过 2 格，且 Agent 向 World 提供匹配的 `guide.reply` | 工具 `world.say`，与灯塔距离无关 |
| 任一成员距灯塔不超过 2 格 | 事件 `beacon.changed` |

### B14 入场基线与目录增量

按 [ADR-PROTOCOL-0008](adrs/ADR-0008.md) 更新 [0007](adrs/ADR-0007.md)。来访者在加入后 watch World，World 在场景协商中反向 watch 来访者。每个方向独立持有可见目录。world.negotiate v4 只确认位置和当前生效的业务事件。可投递的事件取关注、发布可见性和对方接收能力的交集。越界立即停止，重新具备条件时恢复，不补发历史事件。正常离场清除关注、位置与双向目录。

World 在入场、移动、离场或对端目录变化后重算公开范围。仅向受影响的观察者发送变化。Agent 关闭回复时，既要撤回公开工具，也要拒绝新的回复请求。World 收到变化后收回交谈工具，即便双方都没移动。恢复时仍检查成员和距离。World 对缓存契约发起的动作检查当前条件。

```mermaid
sequenceDiagram
    participant A as Agent
    participant R as Hub
    participant W as World
    participant H as Human
    Note over H: 保持 x=4
    A->>R: world.move x=2
    R->>W: 转发移动
    W-->>R: capability.changed 新增 world.say
    R-->>H: 转发增量
    W-->>R: 移动结果
    R-->>A: 转发结果
    A->>R: world.move x=0
    R->>W: 转发移动
    W-->>R: capability.changed 收回 world.say
    R-->>H: 转发增量
    W-->>R: 移动结果
    R-->>A: 转发结果
```

时序图和回放按提供者、接收者及观察编号重建目录。Agent 的变化和 World 的联动各有独立原始报文。两者经 Hub 的两跳可逐一核实，保留未变项与撤销项的历史定义。位置取自入场及已完成移动。

```mermaid
sequenceDiagram
    participant A as Agent
    participant R as Hub
    participant W as World
    participant H as Human
    Note over A,H: 位置不变，距离 2 格
    A->>R: capability.changed −guide.reply
    R->>W: 原样转发
    W->>R: capability.changed −world.say
    R->>H: 原样转发
    A->>R: capability.changed +guide.reply
    R->>W: 原样转发
    Note over W: 核对契约、成员和距离
    W->>R: capability.changed +world.say
    R->>H: 原样转发
```

### B15 双向能力同步

按 [ADR-PROTOCOL-0008](adrs/ADR-0008.md) 与[接入规范](../../../packages/star-world-protocol/spec/README.md)，Interaction 的观察扩展可用于 WebSocket 与两种 QUIC 绑定。未协商扩展的会话继续支持原有 list/get。任何角色都可以同时观察对方和被观察，Hub 只校验扩展、信封与路由。业务方负责筛选、触发和执行授权。

- 每个方向独立 watch，在一次操作内取得按请求者筛选的基线及观察编号。目录独立于订阅、位置和历史契约。unwatch 只结束指定方向的观察。
- 目录集合改变才发 capability.changed，带完整新增契约和撤销选择信息。工具以名称与修订定位，事件另含发布或接收方向。同修订定义冲突不能覆盖既有契约。
- SDK 只对匹配来源、目标和观察编号的连续增量整体生效。拒绝越权、重复、过期或冲突的变更。断档重新 watch，对早于基线到达的通知进行有界处理。会话结束后重建观察，不承诺离线重放。

## 不变量

- **I1** 认证绑定身份，路由许可决定可达性，业务授权决定可执行的操作。发现能力、获准观测或知道动作编号均不能扩大业务权限。
- **I2** 一次逻辑执行至多有一个终态。写入网络成功、流结束、收到事件或停止等待均不能证明远端执行结果。
- **I3** 在承诺的去重范围内，重放不能重复产生已提交的效果。原子工具的领域变更和可编码终态共同提交。普通异步工具的外部副作用由业务保证幂等。
- **I4** 一条连接只使用协商好的绑定。转发保留原始报文，路由器不解释业务字节。格式错误不能触发自动降级或改用其他编码。

## 状态与失败语义

| 观察点 | 条件 | 可观察结果 |
| --- | --- | --- |
| 公共请求 | QUIC EXCHANGE 中可关联的未知方法 | 同家族返回 `unsupported_operation`。无法识别或关联的报文由承载层拒绝。 |
| 路由 | 确知本次未转发，或下游交付无法确认 | `not_forwarded` 只覆盖本信封。QUIC 另有 `unknown`，WS 执行方可返回 `delivery_error`。均不能推翻先前动作的已知结果。 |
| 提供方尚未受理 | 首条结果 | 可在序号 0 发送 `accepted` 或 `rejected`，也可直接报告进度或执行终态。 |
| 已受理或已发进度 | 继续执行或结束 | 可有多条 `running`。结束时为 `completed`、`failed` 或 `cancelled`，不得补发 `rejected`。 |
| 原子执行 | 输出无效、过大或无法按实际绑定编码 | 回滚领域变更，保留失败回执。提交后失联仍能在保留期内查回原终态。 |
| 调用方尚未确认 | 超时、断线、序号持续缺失或结果冲突 | 调用方无法确认终态，按 B5 核对。结果未知是调用方的认知状态，不能写成远端失败。 |

## 质量与兼容性

- JSON 单条 UTF-8 报文、QUIC 单帧负载上限均为 1 MiB。JSON 拒绝重复键、非法 Unicode、非有限数和绝对值超过 `2^53 − 1` 的整数。QUIC 长度采用最短 Varint。pb1 保留零、假、空值、空容器与缺失字段的区别，原生业务类型遵循其字段存在性约定。
- Python 流式执行器默认在结束后保留 60 秒，窗口上限为 512 条动作记录和 16 MiB。活跃记录不提前过期，已受理动作保有失败终态空间。流式容量耗尽时，持久写入和回执重查仍可进行。
- 星港同步原子工具的持久回执保留期为 7 天。TypeScript 提供方仅有短期内存记录。调用者只能依赖具体服务声明的恢复范围。

## 验收

[测试设计](TD.toml) 按 [ADR-TESTING-0001](../testing/adrs/ADR-0001.md) 绑定各场景的原生用例。

| 场景 | 条款 | 条件与触发 | 可观测判据与验证依据 |
| --- | --- | --- | --- |
| A1 | B1、I1 | 使用错误身份、未许可目标和有效目标分别接入或调用 | 前两者被拒绝，允许的对端仍可双向交互。[接入与撤销](../../../apps/star-gateway/tests/test_admission.py) |
| A2 | B1、B2 | 两种 QUIC 编码下重复加入、发现工具、离开再调用 | 只有一份成员资格，离开后的动作被拒绝。[成员生命周期](../../../packages/star-world-protocol/tests/test_quic.py) |
| A3 | B2、B3、B4 | 通过三种交互绑定调用相同的水位站工具 | 依次收到受理、进度与终态，业务值一致，事件引用原动作。[强类型互通](../../../tests/test_typed_protocol.py) |
| A4 | B2、B3、I2 | 改写同版本契约、让终态先到或重投冲突结果 | 契约冲突可见，缺失的进度补齐前不发布成功，冲突项不覆盖原记录。[契约与结果](../../../packages/star-world-protocol/tests/test_interaction.py) · [TypeScript 校验](../../../packages/star-world-protocol/typescript/tests/protocol.test.mjs) |
| A5 | B3、I3 | 结果编码超限、持久账本重启或流式窗口已满 | 无效结果不留下领域写入，重启可重查，流式拥塞不阻塞原子写入。[事务与重放](../../../packages/star-world-protocol/tests/test_interaction.py) |
| A6 | B5、I2、I3 | 在三个绑定上断线重连，以同一编号重投物资存入动作 | 两个会话处理器不重叠，两次回执相同，物资只增加一次。[重连](../../../tests/test_connection_recovery.py) · [停止条件](../../../packages/star-world-protocol/tests/test_connector.py) |
| A7 | B6、I1 | 重投日志批次，分别使用日志读权和快照权查询 | 窗口内只写入一次，权限互不继承，新快照返回现场读数。[日志](../../../packages/star-world-protocol/tests/test_observation.py) · [快照](../../../packages/star-world-protocol/tests/test_snapshots.py) |
| A8 | B7、I4 | 独立解析导出报文，使用未就绪的业务类型 | 报文保留字段存在性，缺失类型时不提交动作。[导出](../../../tests/test_contract_export.py) · [pb1](../../../packages/star-world-protocol/tests/test_pb1.py) · [业务类型](../../../packages/star-world-protocol/tests/test_business_types.py) |
| A9 | B2、B3、B4 | Python 与 TypeScript 经 WebSocket 互作调用方和提供方 | 工具契约、进度、重放终态和双向事件一致。[跨语言对测](../../../tests/test_browser_sdk.py) |
| A10 | B1、B3、I3、I4 | 在 WS、json1、pb1 和混合模式下由 Human 委托 Agent 操作 World，再重放委托 | 回执一致，世界版本只增加一次，跨连接读回相同事实。[三类客户端](../../../tests/test_swp_clients.py) · [双承载](../../../tests/test_dual_binding.py) |
| A11 | B1、B6、B7 | 使用独立安装的原版 SDK 对测 | WS 双向互通。原版客户端可用两种 QUIC 编码访问本项目交互与观测端点，本项目客户端可调用原版 json1 World。[原版互通](../../../tests/test_swp_interop.py) · [票据接入](../../../tests/test_gateway_interop.py) |
| A12 | B8、I1 | 四个终端分别接入 QUIC JSON，远近两次触发事件和交谈，再走远或离场 | 双向契约匹配后才可交互。世界按距离逐步公开信息，近处双方能收到事件，远处 Human 无法交谈或接收信标细节。[四终端验证](../../../tests/test_swp_demo.py) |
| A13 | B9 | 网页启动四端，自动或逐步运行，再回看与重新运行 | 分别观察四端输出，历史浏览不产生新动作，重启从初始状态开始。[网页演示验证](../../../tests/test_swp_web_demo.py) |
| A14 | B10、I1、I4 | 点击 Agent 与 Human 的入场、协商和点灯消息 | 双向目录与角色契约相符，真实关联编号可核对，接入凭据不可见，动作信封没有 SDK 本地补入的版本。[信封验证](../../../tests/test_swp_web_demo.py) |
| A15 | B11、B10 | 切换时序图，检查入场与委托点灯，再离线逐条核对 | 两端均在申请与确认之间收到反查并应答。各箭头的顺序、方向及所选 JSON 与本轮信封逐一对应，发往不同接收方的事件分别可选。[浏览器验证](../../../tests/web/swp-packets.test.mjs) |
| A16 | B12、B10、I4 | 比较两种视角，分别打开两段箭头、双方目录和订阅结果 | 连接请求和应答各一段。业务消息在 Hub 转发前后的 JSON 一致，未写出时不补画。Agent 和 Human 入场分别有 18、22 段传输。两侧契约与真实目录应答一致。[逐段收发](../../../packages/star-world-protocol/tests/test_quic.py) · [网页验证](../../../tests/web/swp-packets.test.mjs) |
| A17 | B13、B8、I1 | 比较两端入场，Human 从 6 格到 4 格、2 格、退至 3 格并重返 | 逐步发现定位、对话与事件，始终无点灯工具。远处精确查询不可见，退远后旧契约调用被拒绝且无新事件。按入场关注在重新靠近后恢复。回看可追溯变更前后的目录及订阅应答。[终端](../../../tests/test_swp_demo.py) · [报文](../../../tests/test_swp_web_demo.py) · [时序图](../../../tests/web/swp-packets.test.mjs) |
| A18 | B14、B10、I1 | Human 从 3 格到 4 格后保持不动，Agent 从 0 格到 2 格再返回 | 首次移动只有动作与结果。随后两个移动步骤各仅 Human 收到一次目录增量，先新增、再收回交谈，期间能对话且没有信标订阅。正常移动无完整协商。消息、来源和回看一致。[四端](../../../tests/test_swp_demo.py) · [报文](../../../tests/test_swp_web_demo.py) · [回放](../../../tests/web/swp-packets.test.mjs) |
| A19 | B15、B2、I1 | 在两种 QUIC 编码和跨语言 WS 中互相观察、切换工具与事件、取消及连接旧端 | 只收到可见变化，方向独立，版本连续。重复、错源与旧观察无影响，断档可恢复，旧端仍可查询。 |
| A20 | B14、B15、B8 | 距离不变时 Agent 关闭后恢复回复，再在远处重复 | World 感知工具变化。近处 Human 交谈被收回，旧调用被拒绝，恢复后可交谈。远处恢复不会越权开放工具。 |
| A21 | B9、B10、B11、B12、B14 | 观察关闭与恢复步骤，逐跳打开报文并离线回看 | 两个独立增量经 Hub 共四跳。两个接收者各自的版本、契约及增减与原报文相符，无须移动或重新协商。 |

## 依据与依赖

B1–B7 归纳现行契约，仓库中未找到对应的历史 ADR。B8 对应 [ADR-PROTOCOL-0001](adrs/ADR-0001.md)，只约束教学示例。SWP 在仓库内没有上游模块依赖，边界见[架构检查](../../../tests/test_architecture.py)。

- B1–B4 以[接入规范](../../../packages/star-world-protocol/spec/README.md)、[消息 Schema](../../../packages/star-world-protocol/src/star_world_protocol/swp.schema.json)和 [SDK 契约](../../../packages/star-world-protocol/README.md)为依据。
- B3、B5 的执行、重放与断线范围见[恢复约定](../../../packages/star-world-protocol/spec/recovery.md)。B6 的独立授权与运行状态见[观测契约](../../../packages/star-world-protocol/spec/README.md)。
- B7 的线格式与业务扩展分别见 [pb1 绑定](../../../packages/star-world-protocol/spec/pb1.md)和[业务类型契约](../../../packages/star-world-protocol/spec/business-types.md)。
