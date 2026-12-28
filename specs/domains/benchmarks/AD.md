---
id: AD-BENCHMARKS
title: Benchmarks · 居民行为与传输评测
status: active
decisions: [ADR-TESTING-0001]
depends_on: [AD-AGENT, AD-WORLD, AD-PROTOCOL]
---

# Benchmarks · 居民行为与传输评测

[规范索引](../../index.md) · [测试设计](TD.toml)

## 目的与边界

开发者可在可控条件下比较居民行为和通信表现。评测先核对结果有效性，再报告观察值。行为规则和协议由被测模块定义，评测不替代产品验收。运行时应用不依赖本项目。

## 运行时架构

```mermaid
flowchart LR
    F[虚拟时钟] --> R[居民策略]
    R --> W[岛屿规则]
    W --> F
    C[并发采样器] --> H[回环 Hub]
    H --> S[水位站]
    S --> V[校验后统计]
```

## 模块划分与依赖

[Fieldwork](../../../benchmarks/src/star_benchmarks/suites/fieldwork.py) 控制时间与参与者，复用居民决策和岛屿规则。[Transport](../../../benchmarks/src/star_benchmarks/suites/transport.py) 负责采样与计量，连接由[回环适配器](../../../benchmarks/src/star_benchmarks/adapters/loopback.py)建立。

## 目录结构

```text
benchmarks/
├── src/star_benchmarks/adapters/    测试环境与协议连接
├── src/star_benchmarks/suites/      评测场景
└── tests/                           结果与输入边界
```

## 关键交互

```mermaid
sequenceDiagram
    participant C as 采样器
    participant H as Hub
    participant S as 水位站
    C->>H: 请求指定采样点
    H->>S: 转交带编号请求
    S-->>C: 经 Hub 返回受理、进度、完成与读数
    C->>C: 核对顺序、原动作标识和读数
    C->>C: 仅完整有效批次计算分位数
```

## 领域概念与公开契约

[评测入口](../../../benchmarks/README.md)定义模拟分钟、动作总量、并发度和传输绑定。行动次数依实际世界效果统计。一次延时从发起请求至取得可解码的完整终态，单位为毫秒。

## 预期行为

### B1 居民评测

在内存世界推进模拟时间。未委托时核对探索、补给、休息与无越权施工。明确开工后在资源竞争和重建角色运行时的条件下，检查实际工程与留存记忆。

### B2 有效采样

WS 和两种 QUIC 编码使用同一水位站。每条响应须有正确顺序、原动作引用和目标点读数。预热不进计时批次。全部样本有效后报告完成数、并发度、每秒完成量和 P50、P95、P99。

## 不变量

- **I1** 评测使用临时环境与固定的离线提供者。玩家未授权时，不以越权施工换取更高完成数。
- **I2** 失败或不完整的动作不能计为成功样本。批次分位数必须单调不减。

## 状态与失败语义

动作数为 1 至 10000，并发度为 1 至 16 且不超过动作数。参数越界在测量前拒绝。顺序、关联或读数不符时停止该批次，不能用剩余成功请求补齐报告。

## 质量与兼容性

虚拟时间适用于本地离线策略。延时和吞吐量仅描述同机回环、所选负载和运行环境。无公网容量或绝对性能保证。

## 验收

| 场景 | 条款 | 给定条件与触发 | 可观察判据 |
| --- | --- | --- | --- |
| A1 | B1、I1 | 比较无玩家与已委托的世界，重建策略并改变同伴目的地 | 无人时能补给与巡查且没有擅自开工，已获准的工程可继续，记忆可恢复 |
| A2 | B2、I2 | 对三种绑定分别并发请求，另输入越界参数和正确流程下的错误读数 | 有效批次完成数正确，分位数有序，非法批次无成功报告 |

## 依据与依赖

B1–B2 依据[评测说明](../../../benchmarks/README.md)与[回环测量实现](../../../benchmarks/src/star_benchmarks/suites/transport.py)。依赖 [Agent](../agent/AD.md)、[World](../world/AD.md)、[Protocol](../protocol/AD.md)。

本领域整理既有承诺，未发现对应的历史 ADR。[ADR-TESTING-0001](../testing/adrs/ADR-0001.md) 只规定验收与证据的关联方式。
