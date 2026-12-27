---
id: "P-0032"
title: "实测 AUI Chat 经 Star Model 直连 Responses 的首字"
status: accepted
rfcs: ["RFC-AUI-0025"]
---

# 实测 AUI Chat 经 Star Model 直连 Responses 的首字

## 用户原话

2026-12-27（UTC），Star Space 当前工作区，接续 [P-0031](P-0031-aui-first-content.md) 对 Codex 路径的分段计时。

> 行，那就用 Star Model 现有的 OpenAI Responses 适配器直连一下，保留 SWP 和完整的 AUI 描述规范，在 AUI Chat 里面实测一下，看看首字延迟能不能压到一秒以内。如需要 API Key 的话告诉我。我给你。

同日补充。

> 用我现有的 API Key 吧，你告诉我放在哪个文件里，我配好之后你就接着在 AUI Chat 里实测一下。

## 需求理解

| 要求 | 可核实结果 | 来源 |
| --- | --- | --- |
| R1 | 用户使用已有密钥在 Chat 选择直连宿主，经相同的 SWP 动作和完整编写规范获得模型选择的文字或组件。凭据只留在宿主侧 | “现有的 OpenAI Responses 适配器”“保留 SWP 和完整的 AUI 描述规范”及补充 |
| R2 | 固定测试条件在真实页面测量可见首字，区分成功、失败及未测，标明是否小于一秒 | “在 AUI Chat 里面实测一下” |

一秒是试验目标。未约定达标比例、改用不同模型或购买优先处理。具体选择见 [RFC-AUI-0025](../domains/aui/rfcs/RFC-0025.md)。
