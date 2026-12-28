---
id: P-0005
title: 显示 Hub 转发和双方收到的能力
status: accepted
rfcs: [RFC-PROTOCOL-0005]
---

# 显示 Hub 转发和双方收到的能力

2026-12-26，项目 Codex 对话「SWP examples」。用户查看 [P-0004](P-0004-swp-sequence.md) 的时序图后提出

> 我有个疑问，为什么时序图里面 Agent 和 Human 都是直接和 World 通信的？我理解所有消息都应该经过 Hub 转发，能不能把经过 Hub 转发的过程也画出来？并且 negotiation 的时候会交换工具和事件的协议，是不是应该在 Agent 和 world 这两侧展示出来，他们互相获得了什么能力？

| 要求 | 观察与验收 |
| --- | --- |
| R1 | 分清 Hub 自己处理的连接消息和经 Hub 代转的消息，能够查看每段对应的报文。 |
| R2 | 分别看出 World 和来访方收到了哪些工具、事件及其协议。 |

[RFC-PROTOCOL-0005](../domains/protocol/rfcs/RFC-0005.md) 覆盖两项要求。按现行契约，目录说明能力，调用是否获准仍取决于提供方。
