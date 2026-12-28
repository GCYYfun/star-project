# Star Space 开发包

此包供外部项目在本地联调。包含六个 Python wheel、浏览器 WebSocket SDK、协议文件和独立示例。没有游戏存档、访问令牌、证书或旧项目源码。

**只开发第三方角色**　参阅[接入步骤](ac-consumer.md)和[星港 Profile 1](profile-1.md)。只安装 SWP wheel 即可启动独立的 `agent.py`。接入目标由运营方的一次性票据提供。

## 在解压目录试跑

需要 Python 3.13+ 和 uv。第三方依赖由包管理器安装。通信示例自动创建临时凭据和本机端口，退出后清理。不使用模型密钥。

```sh
shasum -a 256 -c SHA256SUMS
uv venv --python 3.13
uv pip install python/*.whl
.venv/bin/python -I installed.py
.venv/bin/python -m examples.swp mixed
.venv/bin/python -I station.py ws
.venv/bin/python -I station.py quic
.venv/bin/python -I station.py pb1
.venv/bin/python -I contracts/check_contracts.py contracts
```

在自己的 TypeScript 项目里用 `pnpm add /path/to/browser/star-swp-0.1.0.tgz` 安装，然后从 `@star/swp` 导入 `Connection`。浏览器走 WebSocket。QUIC 应用使用 Python SDK。

## 文件导航

- [SWP 四终端入门](examples/swp/README.md)演示 QUIC JSON 下加入世界、双向能力协商、移动、近距离对话和信标事件。
- `contracts/` 包含各协议的 Schema、两种 QUIC 编码的样例和标准 Protobuf 文件。先读 [说明](contracts/README.md) 与[协议规范](spec/README.md)。
- `directory_agent.py` 是仅依赖 SWP 的外部 AC。启动器通过标准输入交付一次性票据。目录和世界的能力见 `contracts/ac/1/`。
- `station.py` 是独立的工具、事件和网络示例。`scout.py` 是外部探路员。要进入星港，部署方须先使用 `scout.toml` 配置身份，分别向双方提供同一枚专用的 `STAR_SCOUT_TOKEN`。只将公有 CA 证书交给访客。
- 长期连接使用 `from star_world_protocol import Connector, Backoff`。将每次创建新客户端的函数传入 `Connector`。处理器在每次重新接入时恢复订阅，写入动作由应用按原编号核对。参见[生命周期](spec/recovery.md)与 `scout.py`。
- `installed.py` 用于验证隔离安装。示例使用本地回环地址。完整 Game、Link 网页与存档由星港部署方托管。
