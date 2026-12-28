# 接入示例

在工作区根目录运行。[集成指南](../docs/integration.md)包含部署参数和完整命令。

| 入口 | 验证内容 |
|---|---|
| [python -m examples.ac](ac/README.md) | 在本机 3D 星港遇见独立 AC，聊天、添加到 Star Link，再离岛续聊 |
| [SWP 四终端入门](swp/README.md) | 用 `python examples/swp/web_demo.py` 在一个网页中自动演示，或分别启动四端。观察双向协商、距离、对话与事件。仅 QUIC JSON |
| [python -m examples.swp](swp/README.md) | 独立 Gateway 与三类客户端。四种线路上的委托、事件、越权拒绝与重连核对 |
| [station.py](station.py) | 仅使用公开 SDK 的水位站，请求、进度回执和事件 |
| [visitor.py](visitor.py) 与 [scout.py](scout.py) | 通过授权的 SWP 对端访问星港 |
| [directory_agent.py](directory_agent.py) 与 [verify_directory.py](verify_directory.py) | 外部 AC 在断线、重启和程序替换后保持长期身份 |
| [export_contracts.py](export_contracts.py) 与 [package_sdk.py](package_sdk.py) | 导出公开契约和独立开发包 |
| [mailbox](mailbox) | 早期信箱模型的隔离示例 |

[星港世界](../apps/star-game/worlds/harbor/README.md)随 Game 交付。[评测](../benchmarks/README.md)可独立执行。
