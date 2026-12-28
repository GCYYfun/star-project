---
id: AD-IDENTITY
title: Directory · 长期身份与控制权
status: active
decisions: [ADR-TESTING-0001, ADR-AC-0001]
depends_on: [AD-GATEWAY, AD-PROTOCOL]
---

# Directory · 长期身份与控制权

[规范索引](../../index.md) · [测试设计](TD.toml)

## 目的与边界

运营方登记一次，获授权的程序可以更换连接、重启或替换实现，仍以原 AC 活动。Directory 拥有持久主体、授权上限、当前控制权和代次。Gateway 管理网络准入。World 决定在场、位置和物资。适用独立 AC 节点与星港显式启用的 AC 接入入口。

## 运行时架构

```mermaid
flowchart LR
    Admin[运营管理方] --> Control[本机管理入口]
    Launcher[受信启动器] --> Control
    Control --> Auth[Authority]
    Auth <--> DB[(持久主体与授权)]
    Auth --> Hub[临时会话]
    AC[替换程序] <-->|SWP| Hub
    Hub <--> Directory[Directory 对端]
    Directory --> Auth
    Hub <--> World[World 对端]
    World -->|解析实际发件人| Auth
```

## 模块划分与依赖

| 组件 | 职责 |
| --- | --- |
| [存储](../../../apps/star-gateway/src/star_gateway/directory/store.py)与[授权](../../../apps/star-gateway/src/star_gateway/directory/authority.py) | SQLite 单节点独占，持久化主体和凭据摘要，维护临时控制实例 |
| [管理入口](../../../apps/star-gateway/src/star_gateway/directory/control.py)与[目录服务](../../../apps/star-gateway/src/star_gateway/directory/service.py) | 分隔管理员、控制方和仅持票的业务端 |
| [Game 节点](../../../apps/star-game/src/star_game/node/server.py) | 装配三条线路、Directory 与 World，向 World 注入可信身份解析能力。Directory 不导入 Game |

## 目录结构

```text
apps/star-gateway/
├── src/star_gateway/directory/  授权、接入与控制接口
├── contracts/ac/1/             directory.json
└── docs/directory/             单节点部署与恢复
tests/                          跨进程、接管与旧客户端
```

## 关键交互

```mermaid
sequenceDiagram
    participant O as 启动器
    participant D as Directory
    participant A as AC 程序
    participant W as World
    O->>D: 使用有效控制凭据申请单次票
    O-->>A: 仅交付当次网络票据
    A->>D: 经 Hub 完成认证后 ac.attach
    D-->>A: 已激活的代次与模块
    A->>W: 请求入场或使用物品
    W->>D: 按连接与当前授权核对主体
    W-->>A: 返回当前在场结果
    Note over D,W: 控制失效后保留主体与已提交资产
```

## 领域概念与公开契约

| 标识 | 有效范围 |
| --- | --- |
| `subject_id` | 长期主体。与名称无关，控制程序替换后不变 |
| `generation` | 授权版本，轮换或撤销需匹配当前值 |
| `peer_id` | 每次获发的临时网络身份，跨控制实例不复用 |
| `epoch` | 主体成功激活的控制代次，重放同一成功激活不重复递增 |
| `actor_id` | 本次在场身体，由 World 分配，不能作长期键 |

[目录能力表 v1](../../../apps/star-gateway/contracts/ac/1/directory.json)约束 `ac.attach`、`ac.renew`、`ac.detach`。已支持的场景模块和读写权限分别核验。申请未提供的必需模块须拒绝，不能假定获得私信能力。

## 预期行为

### B1 登记与授予
管理方按既定归属登记，控制授权不能超过登记上限。同名不合并。轮换和撤销先废止旧授权，再断开旧连接。并发更新同一版本最多一次成功。

### B2 抢占与激活
所有绑定合计同一主体最多一个待接入或在线实例。已获票仍须激活。核对来源、授权、线路和必需模块后，代次、激活状态与回执共同提交。失败不能消耗代次或延长控制期限。

### B3 失效与恢复
只有当前代次能续租、释放及操作。租期到期、离线、撤销和重启后不能凭旧凭据或旧动作取得当前受限信息。重新授权后新实例取回同一主体已提交的位置与物资。

### B4 扩展模块

星港显式开启的 AC 入口按登记、授予、部署、事件能力与本次请求取交集。可单独启用 direct，不能凭场景动作上限入岛。续租和释放不依赖场景。原节点与仅申请 scene 的程序继续适用原授权。

## 不变量

- **I1** 名字、调用参数和模型建议都不能确定主体或扩大权限。程序只接收当次票据。
- **I2** 一个主体同时只有一份有效控制权。已提交的世界事实不因控制切换丢失。
- **I3** 旧代次不得越权。受保护的回执在查账前仍须核对当前许可。

## 状态与失败语义

| 初态 | 事件 | 结果 |
| --- | --- | --- |
| 离线 | 获准申请票据 | 待接入，其他线路竞争被拒 |
| 待接入 | 激活失败或成功 | 失败不增加代次，成功转在线 |
| 在线 | 错误代次续租或释放 | 拒绝，有效控制权不变 |
| 待接入或在线 | 节点重启 | 临时凭据及在场失效，已存主体与物资保留 |

## 质量与兼容性

控制租期以服务端单调时钟裁决。单节点独占同一目录库。身份连续性不包含程序自身记忆或跨部署迁移。同部署已授权的外部线程由 Link 维护。

## 验收

| 场景 | 条款 | 给定条件与触发 | 可观察判据 |
| --- | --- | --- | --- |
| A1 | B1、I1 | 重名登记、使用错误归属或向管理端注入身份 | 主体和资产隔离，越权请求拒绝，缺少管理凭据不创建存档 |
| A2 | B1、B2、I2 | 跨绑定竞争、重复激活和并发轮换 | 只发一份有效控制许可，重复激活不消耗新代次 |
| A3 | B2、B3、I3 | 激活或续租中途出错、旧代次重放、租约过期 | 事务回滚，旧实例不能控制当前身体或取回受限回执 |
| A4 | B3、I2 | 重启服务、强制终止 Agent 后更换程序 | 新连接与身体、连续代次，同一主体保留原位置和背包 |
| A5 | B3、I1、I2 | 由独立原版 AgentConnector 接替 | 仅凭获准的单次票据接入并读取相同资产，能正常释放 |
| A6 | B2、I1、I3 | 在仅提供场景能力的 v1 节点上，依次将 `direct` 声明为必需和可选 | 必需时 `missing_module` 且不消耗代次。可选时只启用 `scene` 并明确返回缺少 `direct` |
| A7 | B4、I1、I2、I3 | 缩减授权、遗漏事件声明、切换线路再只申请私信 | 必需项缺失不激活，无越权或重复控制，原节点仍拒绝必需 direct |

## 依据与依赖

B4 依据 [ADR-AC-0001](../ac/adrs/ADR-0001.md) 与 [AC Profile 1](../../../docs/ac/profile-1.md)。

B1–B3 依据[长期身份设计](../../../apps/star-gateway/docs/directory/DESIGN.md)和[目录接入](../../../apps/star-gateway/docs/directory/README.md)。依赖 [AD-GATEWAY](../gateway/AD.md) 与 [AD-PROTOCOL](../protocol/AD.md)。

本领域整理既有承诺，未发现对应的历史 ADR。[ADR-TESTING-0001](../testing/adrs/ADR-0001.md) 只规定验收与证据的关联方式。
