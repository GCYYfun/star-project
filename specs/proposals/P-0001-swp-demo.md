---
id: P-0001
title: 在四个终端里观察 SWP 入场、协商与交互
status: accepted
rfcs: [RFC-PROTOCOL-0001]
---

# 在四个终端里观察 SWP 入场、协商与交互

## 用户原话

本项目 Codex 对话「SWP examples」，2026-12-24，确认四终端 MVP 的消息。

> 行，就按照这个 MVP 来，在 examples/swp 下写四个可以独立启动的 demo，先只用 QUIC JSON。然后按照 Hub、World、Agent、Human 的顺序启动，给我演示一下加入世界、协商和交互的过程。
> 注意要有双向的协商，World 的事件信息能被 Agent 和 human 感知到，当然可以是有条件的被感知到，比如说有距离限制，上来交互的信息可能也不是全知全能的信息，可以是渐进式暴露。
> 我觉得 human 与 Agent 是否能通信其实取决于 world，不取决于 hub。

## 需求理解与验收场景

| 要求 | 操作 | 可观察的预期结果 |
| --- | --- | --- |
| R1 | 在独立终端依次启动 Hub、World、Agent、Human | 仅使用 QUIC JSON。能区分接入 Hub 和加入 World，能手动连续交互。 |
| R2 | Agent 和 Human 分别加入 | 参与者查看 World 的能力，World 也核对参与者提供的能力。双方能确认协商结果。 |
| R3 | 改变观察条件，重复查询并触发事件 | World 按条件提供信息。两端都能感知符合条件的事件，范围外不收到相应细节。 |
| R4 | 改变世界内条件后再次与 Agent 通信 | Hub 的路由保持不变，World 的判断能改变通信结果。 |

## 范围与约束

本轮范围为 SWP 教学示例。沿用信标场景。位置、距离阈值和固定回复是便于复现的示例取值，用户没有指定具体数值或要求改变底层协议。

## 关联 RFC

[RFC-PROTOCOL-0001](../domains/protocol/rfcs/RFC-0001.md) 覆盖 R1–R4。
