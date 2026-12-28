---
id: P-0010
title: 双向能力增量同步与向导服务联动
status: accepted
rfcs: [RFC-PROTOCOL-0008]
---

# 双向能力增量同步与向导服务联动

来源为 Codex 对话「SWP examples」，承接 [P-0007](P-0007-swp-push.md)。

> 我有个疑问，为什么 catalog.changed 是 World 的业务事件？我理解能力的增量更新应该是 SWP 协议本身的能力，而且应该是双向的。如果 Agent 提供的工具和事件发生了变化，World 也应该能感知到。你觉得呢？

用户采纳将 watch、changed、unwatch 归入 SWP 的方案，并要求

> 行，就按照这个方案来，按照 SDD 的流程，把双向能力增量更新做到 SWP 协议层。然后在 demo 里面演示一下，Agent 主动关闭和恢复 guide.reply 时，World 如何感知，并联动收回和重新开放 Human 的 world.say。时序图也同步更新一下。

| 要求 | 可观察结果 |
| --- | --- |
| R1 | 任一参与者均可提供及持续观察按对端筛选的工具、事件和方向。SDK 维护增量、版本与恢复，保留旧端互通。 |
| R2 | 位置不变时，向导服务的关闭和恢复传到 World，World 按当前条件更新 Human 的交谈工具，实际交谈结果一致。 |
| R3 | 时序图与回放能逐跳核对两段独立变化、两份目录和真实 JSON。 |

[方案](../domains/protocol/rfcs/RFC-0008.md) 中的版本字符串、命令与演示顺序属于工程选择。
