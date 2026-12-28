---
id: P-0003
title: 从终端消息查看实际 SWP JSON
status: accepted
rfcs: [RFC-PROTOCOL-0003]
---

# 从终端消息查看实际 SWP JSON

2026-12-24，项目 Codex 对话「SWP examples」，网页四终端后的原话。

> 我觉得现在看到的还是日志，能不能在网页上点击某一条消息，展开查看实际传输的 SWP JSON 报文？我尤其想看一下 Agent 和 Human 加入 World 时，双向 negotiation 到底交换了哪些信息。注意可视化的布局，显示方式，简洁清晰，不要满屏的无排版的数据。

| 要求 | 观察与验收 |
| --- | --- |
| R1 | 点击终端中的协议消息，看到本轮真实传输的 JSON 及关联应答。 |
| R2 | 分别查看 Agent、Human 入场，能区分加入、双向能力查询、申请和确认。 |
| R3 | 从简要说明进入具体报文，长契约可以按需展开。 |

沿用 [P-0002](P-0002-swp-web.md) 的网页范围。[RFC-PROTOCOL-0003](../domains/protocol/rfcs/RFC-0003.md) 覆盖以上三项。脱敏与重放隔离沿用项目宪章。
