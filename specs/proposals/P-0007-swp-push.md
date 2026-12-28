---
id: P-0007
title: World 主动通知可见能力变化
status: accepted
rfcs: [RFC-PROTOCOL-0007]
---

# World 主动通知可见能力变化

来源为项目 Codex 对话「SWP examples」。用户在 [P-0006](P-0006-swp-visibility.md) 的演示后提出

> 我有个疑问，为什么 Human 每移动一次都要重新进行一次完整的 negotiation？如果 Human 没动，是 Agent 走近了或者离开了呢？我觉得应该由 World 在可见能力发生变化时主动通知客户端，增量更新工具和事件。能不能在 demo 里面演示一下这个过程？

| 要求 | 可观察结果 |
| --- | --- |
| R1 | 不再每次移动都完整协商，只有可见集合变化才收到增量通知。 |
| R2 | Human 原地不动，Agent 走近和离开能改变 Human 的交谈工具。 |
| R3 | 能在真实传输、客户端和回放里核对工具、事件的增减。 |

[RFC-PROTOCOL-0007](../domains/protocol/rfcs/RFC-0007.md) 覆盖三项要求。通知名称、版本规则与距离示例是实现选择。
