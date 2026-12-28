---
id: P-0006
title: 观察 World 按身份与位置逐步公开能力
status: accepted
rfcs: [RFC-PROTOCOL-0006]
---

# 观察 World 按身份与位置逐步公开能力

来源为项目 Codex 对话「SWP examples」。用户查看 [P-0005](P-0005-swp-relay.md) 的两侧目录后提出

> 我有个疑问，为什么 Agent 和 Human 协商后获得的 World 的工具和事件是一样的？我理解 World 应该可以根据身份、位置等条件，渐进式地暴露不同的能力，这个过程能不能也在 demo 里面演示出来？

| 要求 | 可观察结果 |
| --- | --- |
| R1 | 能从实际协商报文分辨不同身份发现的 World 工具与事件。 |
| R2 | 同一 Human 移动时能观察目录变化，以及对交互和事件的影响。 |

[RFC-PROTOCOL-0006](../domains/protocol/rfcs/RFC-0006.md) 覆盖两项要求。示例的分区、工具选择与刷新时机由实现设计决定，用户没有指定全局角色权限表。
