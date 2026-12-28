---
id: AD-LAUNCHER
title: Launcher · 本机启动与进程交接
status: active
decisions: [ADR-TESTING-0001]
depends_on: [AD-GATEWAY, AD-GAME, AD-LINK]
---

# Launcher · 本机启动与进程交接

[规范索引](../../index.md) · [测试设计](TD.toml)

## 目的与边界

开发者可从工作区选择一个部署或运行演示。启动器负责固定入口、参数和网页路径。应用负责解析部署参数、凭据检查、存档、服务就绪和停止。这里的依赖指运行时启动目标，启动器不导入业务包。

## 运行时架构

```mermaid
flowchart LR
    U[终端] --> L[Launcher]
    L -->|up harbor| H[星港]
    L -->|up gateway| G[模型网关与 Hub]
    L -->|up directory| D[独立节点]
    L -->|demo 或 play| T[演示或配对]
```

## 模块划分与依赖

[命令入口](../../../devtools/launcher/src/star_launcher/__main__.py) 将用户输入映射到固定 Python 模块，按需推导网页目录，再将当前进程交给选定目标。Launcher 不拥有应用状态。

## 目录结构

```text
devtools/launcher/
├── src/star_launcher/    命令与进程交接
├── tests/                入口及路径边界
└── web/                  预留说明
```

## 关键交互

```mermaid
sequenceDiagram
    participant U as 开发者
    participant L as Launcher
    participant A as 选定应用
    U->>L: 指定部署并传入应用参数
    alt 已知入口
        L->>A: 以当前解释器原位执行目标模块
        A-->>U: 应用自行报告启动结果
    else 未知入口
        L-->>U: 用法错误，退出码 2
    end
```

## 领域概念与公开契约

[命令表](../../../devtools/launcher/README.md) 定义 `up`、`demo` 和 `play` 的目标。`STAR_GAME_WEB` 和 `STAR_LINK_WEB` 由调用方分别覆盖。

## 预期行为

### B1 单一入口

一次命令只选择一个部署。未知或缺失的部署在进入应用前被拒。额外参数按原顺序和边界传递，含空格的值保持一个参数。

### B2 资源定位

仅在根目录检测到工作区标识且启动星港时，补足未提供的两个网页路径。独立部署或在工作区外运行时不猜测网页构建位置。

## 不变量

- **I1** 可执行模块由固定命令确定。未经 shell 再解释，无后台守护进程。
- **I2** 调用方已有的网页路径优先。进程交接不能证明应用已就绪。

## 状态与失败语义

未知命令或部署以用法错误终止。交接成功后由目标应用直接接收信号。端口冲突、缺少凭据和就绪失败按应用契约反馈，不自动启动另一套部署。

## 质量与兼容性

仅为本机命令行和预构建网页提供启动入口。星港和独立 Gateway 的默认端口有重叠，多部署共存需显式分配端口。

## 验收

| 场景 | 条款 | 给定条件与触发 | 可观察判据 |
| --- | --- | --- | --- |
| A1 | B1、I1 | 分别启动三个部署、演示和配对，另尝试无效部署及带空格参数 | 模块与命令表一致，单次交接，参数不拆分，错误命令退出 2 |
| A2 | B2、I2 | 分别从工作区内外执行，显式覆盖一个网页路径，观察应用就绪 | 只补齐适用的默认值，已有配置不变，应用未就绪时不报告可用 |

## 依据与依赖

B1–B2 依据 [Launcher 入口与环境](../../../devtools/launcher/README.md)。交接目标见 [Gateway](../gateway/AD.md)、[Game](../game/AD.md) 和 [Link](../link/AD.md)。

本领域整理既有承诺，未发现对应的历史 ADR。[ADR-TESTING-0001](../testing/adrs/ADR-0001.md) 只规定验收与证据的关联方式。
