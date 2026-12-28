---
id: P-0004
title: 在四端时序图中查阅每条 SWP 消息
status: accepted
rfcs: [RFC-PROTOCOL-0004]
---

# 在四端时序图中查阅每条 SWP 消息

2026-12-25，项目 Codex 对话「SWP examples」，在 [P-0003](P-0003-swp-packets.md) 的报文查看器之后，用户原话为

> 我觉得是不是可以再增加一个时序图的视图，把 Hub、World、Agent、Human 之间的消息按照实际传输顺序画出来，点击每一条消息就能查看对应的 SWP JSON 报文，这样双向协商的过程会更直观。

| 要求 | 观察与验收 |
| --- | --- |
| R1 | 在同一页切换四终端与四个角色的时序图。 |
| R2 | 能按本轮实际顺序辨认消息方向，看出订阅申请和确认之间的反向查询。 |
| R3 | 任意箭头都能打开相应的 SWP JSON。 |

[RFC-PROTOCOL-0004](../domains/protocol/rfcs/RFC-0004.md) 说明观察顺序的依据和图中一次转发的表示方式。
