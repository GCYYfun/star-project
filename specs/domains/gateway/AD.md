---
id: AD-GATEWAY
title: Star Gateway · 入口与会话
status: active
decisions: [ADR-TESTING-0001]
depends_on: [AD-MODEL, AD-PROTOCOL]
---

# Star Gateway · 入口与会话

[规范索引](../../index.md) · [测试设计](TD.toml)

## 目的与边界

独立 Gateway 为模型调用方提供 HTTP 接口，为受信后端签发限时网络身份，为 SWP 对端提供按绑定隔离的 Hub。角色归属由 Directory 维护。世界动作和私聊授权仍归目标服务。部署可以只启用其中的入口。

## 运行时架构

```mermaid
flowchart LR
    HTTP[模型客户端] --> API[HTTP 格式适配]
    API --> Model[Star Model]
    Issuer[受信后端] --> Control[本机管理 HTTP]
    Control --> Lease[SessionHub 会话和单次票据]
    Lease --> WS[WS Router]
    Lease --> Q[QUIC Router]
    Client[SWP 对端] <--> WS
    Client <--> Q
    Monitor[观测客户端] <--> O[独立 Collector]
```

## 模块划分与依赖

| 组件 | 职责与对外边界 |
| --- | --- |
| [配置](../../../apps/star-gateway/src/star_gateway/configuration.py)与[服务](../../../apps/star-gateway/src/star_gateway/server.py) | 校验配置、读入独立凭据、按需装配监听器。单一启动上下文管理生命周期 |
| [模型 HTTP](../../../apps/star-gateway/src/star_gateway/http.py) | 控制容量、转换请求和响应。只访问已装配的模型能力 |
| [管理客户端](../../../apps/star-gateway/src/star_gateway/client.py)与[会话](../../../apps/star-gateway/src/star_gateway/sessions.py) | 管理端认证、租期、票据和撤销。每个绑定独立保存临时状态 |
| [WS 适配](../../../apps/star-gateway/src/star_gateway/router.py)与[端点](../../../apps/star-gateway/src/star_gateway/hosting.py) | 使用 SWP Router、QUIC 和观测实现。无 Game、Agent、Link 依赖 |

## 目录结构

```text
apps/star-gateway/
├── gateway.toml、managed.toml  模型与受管部署示例
├── src/star_gateway/           配置、监听、会话、格式与可选 Directory
├── contracts/ac/1/             Directory 公布的业务契约
└── tests/                      本机真实端口与模拟上游
```

## 关键交互

```mermaid
sequenceDiagram
    participant I as 受信签发方
    participant G as Gateway
    participant C as 客户端
    participant W as 提供方
    I->>G: 申请限时目标集合
    G-->>I: peer_id 和一次性票据
    I-->>C: 私下交付
    C->>G: system.connect
    G-->>C: 认证成功，消耗票据
    C->>G: 动作
    G->>W: 经双向许可转发
    W-->>C: 经 Hub 返回业务裁决
    I->>G: 撤销
    G--xC: 禁止继续使用并断开
```

## 领域概念与公开契约

- [模型入口](../../../apps/star-gateway/README.md)覆盖 Star 生成和决策、Chat Completions、Responses、Messages、Gemini。管理端与模型端分别认证，凭据互不通用。
- [管理接口 v1](../../../apps/star-gateway/SESSIONS.md)中会话由绑定和 `peer_id` 定位。会话限定目标和期限。票据只用于一次成功绑定，不能超过会话期限。`targets` 只允许显式接收动态身份的服务。
- 控制端就绪、服务上线和业务授权是三项独立事实。事件投递没有业务提交含义。

## 预期行为

### B1 启动与回收
`--check` 先核对监听器、公开名、凭据来源及双向静态路由，不取密钥、不生成 TLS 文件或监听。启动在同样校验后装配服务。全部绑定成功才公布监听地址，部分失败逆序释放。

### B2 模型入口
只接受适用的单一凭据。输入不兼容、重复 JSON 键、容量耗尽及未知模型要显式报错。装配目录时查询公开名不触发推理。流开始前按 HTTP 回报错误，开始后按对应方言结束失败。消费者断开释放上游和槽位。

### B3 函数与用量
普通与流式结果保留已报告的用量、完整函数调用编号和调用结果。并行工具历史不齐或编号含糊须在调用提供方前被拒绝。Star 决策使用默认项绑定的决策能力。

### B4 会话与恢复
静态对端需相互许可。动态身份不能指定自己的编号或访问其他动态身份。竞争使用同一票据最多一方成功。在线禁止抢占，断线后在租期内补票沿用原编号并废止旧票。续期不延长旧票据。过期、撤销和重启清除动态权限。

## 不变量

- **I1** 管理、模型、对端和观测凭据隔离。管理请求拒绝浏览器来源。诊断信息不得带上游私有正文。
- **I2** 目录、协议地址与上游凭据由部署方决定。Hub 不执行客户端业务，不跨绑定自动翻译。
- **I3** 一次授权只开放既定目标。断线恢复不等于重做已执行的业务。

## 状态与失败语义

| 初态 | 触发 | 结果 |
| --- | --- | --- |
| 待接入 | 有效票据完成认证 | 在线，票据已消耗 |
| 在线 | 再签票或断线 | 前者拒绝，后者保留剩余会话期限 |
| 已断开 | 授权仍有效并取得新票 | 重新待接入，目标不变 |
| 任一 | 已撤销或到期 | 不能再连接，已转发的动作须向提供方核对 |

## 质量与兼容性

适用本机单节点。WS 0.1 和 QUIC 0.4 各自认证，QUIC 支持 json1 与 pb1。HTTP 只保证[支持字段](../../../apps/star-gateway/src/star_gateway/formats)的兼容。厂商客户端测试在本机执行，不承诺外部模型可用。

## 验收

| 场景 | 条款 | 给定条件与触发 | 可观察判据 |
| --- | --- | --- | --- |
| A1 | B1、I1 | 缺失凭据预检、注入端口和授权冲突、令后续端口绑定失败 | 预检无外部副作用，冲突拒绝，失败后无残余监听器 |
| A2 | B2、I1、I2 | 请求目录、切换公开名和格式，尝试重复认证和畸形输入 | 选中固定上游，错误凭据、未知目标及无效输入无法发起推理 |
| A3 | B2、B3、I1 | 中断流、在首段前后报错、并发占满后释放 | 无伪成功或私有异常泄漏，槽位可再次使用，增量用量保真 |
| A4 | B3、I2 | 通过兼容入口往返并行函数与 Star 决策 | 调用与结果编号一一对应，异常历史不进上游，决策取自独立接口 |
| A5 | B2、B3 | 四种厂商方言通过独立客户端访问本地模型 | 文本、流式与函数结果均回到下一轮请求 |
| A6 | B4、I1、I3 | 尝试错误来源、跨目标、抢占、过期、撤销和节点重启 | 拒绝未授权连接，旧票和旧租约不恢复，正常目标仍能交互 |
| A7 | B4、I2、I3 | 三种绑定及混合连接上换票重放原委托 | 新票保留同一临时身份，回执一致，世界版本只增加一次 |

## 依据与依赖

B1–B4 依据[独立接入](../../../apps/star-gateway/DESIGN.md)、[会话 v1](../../../apps/star-gateway/SESSIONS.md)、[AD-MODEL](../model/AD.md) 和 [AD-PROTOCOL](../protocol/AD.md)。

本领域整理既有承诺，未发现对应的历史 ADR。[ADR-TESTING-0001](../testing/adrs/ADR-0001.md) 只规定验收与证据的关联方式。
