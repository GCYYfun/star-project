---
id: AD-MODEL
title: Star Model · 模型能力与适配
status: active
decisions: [ADR-TESTING-0001]
depends_on: []
---

# Star Model · 模型能力与适配

[规范索引](../../index.md) · [测试设计](TD.toml)

## 目的与边界

应用通过值对象提出生成或有限选项决策。模型层负责有效输出与终止语义。宿主掌握连接、发布名和凭据。函数调用是建议，是否执行由获授权的业务方决定。

## 运行时架构

```mermaid
flowchart LR
    App[调用方] --> Registry[Registry 或只读目录]
    Registry --> Model[Model]
    Model --> L[语言适配器]
    Model --> D[DecisionModel]
    D --> P[决策适配器]
    L --> Provider[上游或本地实现]
    P --> Provider
    Model --> Audit[本次调用元数据]
```

## 模块划分与依赖

| 组件 | 职责与公开契约 |
| --- | --- |
| [Model](../../../packages/star-model/src/star_model/core.py) | 消费 `Provider.stream(Request)`，统一流式与完整结果，拥有单次调用的累计状态 |
| [函数](../../../packages/star-model/src/star_model/functions.py)与[分片](../../../packages/star-model/src/star_model/fragments.py) | 验证工具声明、参数、标识及历史，按响应装配调用 |
| [DecisionModel](../../../packages/star-model/src/star_model/decisions.py) | 约束输出为请求给定候选之一，校验置信度 |
| [目录](../../../packages/star-model/src/star_model/catalog.py)与[注册](../../../packages/star-model/src/star_model/registry.py) | 选择公开服务与上游目标。独立于 Gateway、协议、Agent 和应用 |

## 目录结构

```text
packages/star-model/
├── src/star_model/   公共入口、值对象、模型、适配器和传输
├── tests/            固定输入、受控流和本机 HTTP 测试
└── DESIGN.md         服务边界与函数契约
```

## 关键交互

```mermaid
sequenceDiagram
    participant A as 调用方
    participant M as Model
    participant P as Provider
    A->>M: 带函数声明的请求
    M->>P: 单次生成
    P-->>M: 文本、调用分片和用量
    alt 合法结束且调用组有效
        M-->>A: 完整建议及关联编号
    else 中断或校验失败
        M-->>A: 明确失败，不能执行部分建议
    end
```

## 领域概念与公开契约

`Request` 是调用方的请求，`Completion` 汇总文本、用量和已验证的调用。一个 `Call.id` 在同一历史中只对应一个调用及其 `ToolResult`。`ChoiceRequest` 的候选由宿主提供。`default` 指向部署选定的默认项。[Python 接口](../../../packages/star-model/README.md)保留独立注册和通过 `star_api` 连接原生 HTTP 两种用法。

## 预期行为

### B1 消费与中断
同一确定性输入下，文本批量输出与完整流拼接相同。单次调用不为获取用量重新生成。只转发已报告的用量，区分零与未提供。正常结束、取消和中途失败均释放资源，分别报告完成、取消或失败。

### B2 函数建议
声明与历史须在调用前有效。合并分片后，校验名称、参数类型、数量、选择策略及关联编号。流正常结束前不得泄出可执行的部分建议。历史缺失、重复或不完整时拒绝继续。

### B3 有限选择
决策可以与语言能力独立替换。冻结调用时的候选，拒绝新增选项、格式异常、拒答和不合法置信度。没有绑定决策能力时明确报告不可用。

### B4 发布与选择
已绑定目录在生命周期内保持映射。拒绝重复名、保留名、未知名或缺失的默认项。原生 Star 生成可选公开别名，决策独立访问服务默认能力。远程明文地址不可作为 Star API 根地址。

## 不变量

- **I1** 调用记录只有诊断元数据和可用用量，不泄露上游正文、提示内容或凭据。
- **I2** Provider 无权改变候选范围、调用方输入或执行实际工具。校验失败没有有效的动作建议。

## 状态与失败语义

| 初态 | 触发 | 可观察结果 |
| --- | --- | --- |
| 待调用 | 未知发布名或历史无效 | 在上游生成前拒绝 |
| 消费中 | 主动关闭或上游截断 | 释放流，已展示片段不构成完成 |
| 核对中 | 合法终止且校验通过 | 输出一次完整结果与可用用量 |

## 质量与兼容性

仅约束已声明的文本、函数和有限决策能力。上游终止信号由各自适配器解释。无法表达的选项须显式失败。固定响应不证明真实供应商在线或决策质量。

## 验收

| 场景 | 条款 | 给定条件与触发 | 可观察判据 |
| --- | --- | --- | --- |
| A1 | B1、I1 | 同一文本供给流式与批量接口，报告一项零用量 | 文本一致，单次调用只消费一个源，零值保留，报告无正文 |
| A2 | B1、I1 | 产生片段后截断、取消或返回带私有正文的错误 | 无成功终态，资源释放，异常和元数据不泄露正文 |
| A3 | B2、I2 | 组装并行调用与结果，插入残片、重复编号和异型参数 | 仅完整合法调用可用，冲突明确失败，历史一一对应 |
| A4 | B3、I2 | 固定候选后替换决策提供者，返回越界项或无效响应 | 可接收合法选择，越界、拒答和缺失能力均不产生选择 |
| A5 | B4、I1、I2 | 切换目录别名与 HTTP 适配器，提交无效目标 | 路由映射正确，原请求不变，冲突名、未知项和不安全的地址被拒 |

## 依据与依赖

B1–B4 依据[模型与服务边界](../../../packages/star-model/DESIGN.md)及[公开接口](../../../packages/star-model/README.md)。无其他 Star 包依赖。

本领域整理既有承诺，未发现对应的历史 ADR。[ADR-TESTING-0001](../testing/adrs/ADR-0001.md) 只规定验收与证据的关联方式。
