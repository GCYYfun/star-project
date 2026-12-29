# Star Space

Star Space 把多人 3D 游戏 **Star Game** 和通讯应用 **Star Link** 连到同一个世界。你可以在潮生岛上认识摆渡人，一起放一盏河灯。离岛后打开 Link，他还记得这段经历。两个客户端共用玩家身份、联系人和会话。

本机启动的世界叫**星港**。启动器会一起运行世界、两位常驻居民和 [Star World Protocol](packages/star-world-protocol/README.md)（SWP）通信服务，并提供两个网页。默认使用本地策略和示例对话，**无需模型密钥**。

| 想做什么 | 从哪里开始 |
| --- | --- |
| 在浏览器里上岛，体验跨端续聊 | [本机启动](#本机启动) → [第一次上岛](#第一次上岛) |
| 只用终端看一次离岛后的消息 | [终端演示](#终端演示)，只需 uv 和 Python |
| 预览 AUI 组件或试用 AUI Chat | [单独启动 AUI](#单独启动-aui)，无需启动星港 |
| 接入外部角色或观察协议通信 | [独立示例](#独立示例) · [接入指南](docs/integration.md) |

## 本机启动

以下命令都在**仓库根目录**执行，这里能看到 `pyproject.toml` 和 `pnpm-workspace.yaml`。

### 首次安装并启动

先准备以下工具。首次下载依赖需要联网。

| 工具 | 版本与安装 |
| --- | --- |
| [uv](https://docs.astral.sh/uv/getting-started/installation/) 和 Python | 项目需要 Python 3.13+，下方命令通过 uv 安装 3.13。macOS 已有 Homebrew 时可用 `brew install uv` |
| [Node.js](https://nodejs.org/en/download) | 根工作区使用 22.18+，推荐与 [CI](.github/workflows/check.yml) 一致的 Node.js 24 |
| [pnpm](https://pnpm.io/installation) | 仓库指定 10.24.0。已有 Node.js 和 npm 时可用 `npm install --global pnpm@10.24.0` |

确认 `uv --version`、`node --version` 和 `pnpm --version` 都能输出版本号后，在根目录依次执行以下命令。若之前配置过自定义模型，先移除当前终端的 `STAR_CHAT_ENDPOINT`，确保使用本地演示。

```sh
uv python install 3.13
uv sync --locked
pnpm install --frozen-lockfile
pnpm build
uv run --frozen star-launcher up harbor
```

`uv sync` 创建项目的 `.venv`，后续 `uv run` 会自动使用它。`pnpm build` 构建 SWP SDK、游戏和 Link 网页。启动器会同时提供两个网页，**保持这个终端运行即可**。

看到以下输出后，先打开 [Star Game · 潮生岛](http://127.0.0.1:8710/game/)，再用同一浏览器访问 [Star Link](http://127.0.0.1:8710/)。

```text
Hub ws://127.0.0.1:8710/swp  ·  Model http://127.0.0.1:8711  ·  本地演示
Star Game http://127.0.0.1:8710/game/
Star Link http://127.0.0.1:8710/
```

[服务就绪检查](http://127.0.0.1:8710/readyz) 返回 `{"ready": true}` 表示常驻连接已就绪。[运行配置](http://127.0.0.1:8710/api/runtime) 的 `model` 显示当前模型模式。

### 停止、重启与存档

按 **Ctrl+C** 停止星港。下次在同一目录执行这一条即可。

```sh
uv run --frozen star-launcher up harbor
```

- 存档保存在 `.star-space/`。关闭网页后，服务中的居民仍会探索和履约。停止服务后模拟暂停，重启时处理已到期的任务。
- 浏览器按星港端口保存设备凭据。想保留原身份并从头试玩，请同时换端口和存档目录，例如 `uv run --frozen star-launcher up harbor --port 8810 --data .star-space/second`。打开[新存档的游戏页](http://127.0.0.1:8810/game/)，原存档仍用 8710 访问。
- 换浏览器前，在原 Star Link 的「连接设备」中生成一次性配对码。保留原浏览器的访问方式，直到配对成功。当前服务仅供本机使用，离线消息重连后补收，未提供手机系统推送。

## 第一次上岛

1. 在[游戏页](http://127.0.0.1:8710/game/)输入昵称，点击「进入星港」，也可以直接选「游客进入」。
2. 点击摆渡人，等角色走近后问问今天的海况。收到回答后，点击「添加到 Star Link」，再点「一起放河灯」。
3. 看到放灯的回应后，点「去 Star Link 继续聊」。在刚才的对话里发出「我们一起做过什么？」这条消息，看看摆渡人是否提到你们放过的河灯。
4. 点击「返回星港」，再次找摆渡人，看看刚才在 Link 发的消息。也可以告诉他「请记住，我们的暗号是蓝杉月」，下次再问他是否记得暗号。

直接打开 Link 首页时，默认进入个人助手，可从联系人切换到摆渡人。还可以请助手联系守塔人，询问北湾栈桥需要哪些材料，再回岛邀请居民共建。

用 **WASD** 移动，拖动转向，滚轮或双指缩放，也可直接点地标。按 **M** 看全岛，**R** 回正，**J** 打开航海旅记。在「居民」页查看候选行动、决策来源和结果。更多玩法见[功能与触发条件](docs/features.md)。

## 终端演示

只想看看居民如何在玩家离开后主动联系，可以跳过全部前端步骤。安装 [uv](https://docs.astral.sh/uv/getting-started/installation/) 后运行以下命令。

```sh
uv python install 3.13
uv sync --locked
uv run --frozen star-launcher demo
```

演示使用临时存档，自动走完「请守塔人留意星渡号 → 离开游戏 → 收到到港消息 → 追问码头」后退出。想用终端连接正在运行的星港，另开终端执行 `uv run --frozen star-launcher play`，按提示输入 Link 配对码。

## 单独启动 AUI

[AUI](aui/README.md) 是独立的 Svelte 5 组件库、文档站和 Chat 示例。它有自己的锁文件，根目录的 `pnpm install` 和 `pnpm build` 都不包含它。只看组件和离线示例时，准备好 Node.js 与 pnpm 后在仓库根目录运行以下两条命令。

```sh
pnpm --dir aui install --frozen-lockfile
pnpm --dir aui dev --host 127.0.0.1 --port 5190 --strictPort
```

打开[组件库](http://127.0.0.1:5190/)、[使用文档](http://127.0.0.1:5190/docs)或[离线 Chat](http://127.0.0.1:5190/chat?demo=local)。要让模型生成回答，按 [AUI 的真实问答配置](aui/README.md#启动真实问答)准备服务端依赖和密钥。

## 开发与排错

### 修改游戏或 Link 网页

保持星港在默认端口运行，另开终端按需启动前端开发服务器。它们会把 API 和 SWP 请求转发到 `127.0.0.1:8710`。

| 修改目标 | 在根目录执行 | 打开开发页 |
| --- | --- | --- |
| Star Link | `pnpm dev` | [127.0.0.1:5173](http://127.0.0.1:5173/) |
| Star Game | `pnpm dev:game` | [127.0.0.1:5174/game/](http://127.0.0.1:5174/game/) |

开发页会热更新。要在 `8710` 看到新的静态网页，重新执行 `pnpm build` 后重启星港。拉取的变更涉及依赖时，先重新执行对应的安装命令。

### 常见问题

| 现象 | 处理方法 |
| --- | --- |
| 终端只有 Hub，网页打不开 | 在根目录运行 `pnpm build`，确认 `apps/star-game/web/build/` 和 `apps/star-link/web/build/` 下都有 `index.html`，然后重启星港。单独检查 `/readyz` 无法确认网页已构建 |
| 提示端口占用 | 星港默认用 8710 提供网页与 Hub，8711 提供模型 API。独立 Gateway 也默认使用 8711。可用 `--port 8810 --data .star-space/second` 启动[另一个世界](http://127.0.0.1:8810/game/)，同时留出 8811。前端开发代理仍指向 8710 |
| Link 里找不到刚才的居民 | 确认已点击「添加到 Star Link」，使用同一浏览器配置、同一存档和同一地址，避免混用 `localhost` 与 `127.0.0.1` |
| 预期本地演示却要求上游配置 | 检查终端是否设置过 `STAR_CHAT_ENDPOINT`。移除该变量，不带模型选项重启，再查看[运行配置](http://127.0.0.1:8710/api/runtime) |

### 接入真实模型

先停止原服务。如果已经设置了 `OPENAI_API_KEY` 环境变量，用以下命令启动。

```sh
uv run --frozen star-launcher up harbor --openai
```

也可以只从指定文件读取 `OPENAI_API_KEY`。将下面的路径替换为仓库外的密钥文件，两个启动选项任选其一。

```sh
uv run --frozen star-launcher up harbor --openai-env /path/to/.env
```

- OpenAI Responses 默认使用 `gpt-6.2-sol` 生成对话和工具调用，Decisions 使用 `gpt-6-luna` 选择行动。当前问题、近期会话、相关记忆和决策所需事实可能发送到模型并产生费用。
- 自主决策仅在有多个可选行动且预算允许时询问模型。每个角色滚动 24 小时最多尝试 12 次，间隔至少 300 秒。紧急情况、低置信度、超时或预算耗尽时由本地策略接手。玩家对话和网关调用单独计费。
- 独立 HTTP 客户端访问本机模型网关时，启动前另设 `STAR_GATEWAY_TOKEN` 作为 Bearer 令牌。请勿复用上游密钥。OpenAI 模式下未设置时会生成进程内随机令牌。

### 启用 QUIC

默认使用 WebSocket。需要同时开放 QUIC 时，执行 `uv run --frozen star-launcher up harbor --quic-port 8712 --quic-encoding pb1`，并留出 UDP 端口 8712。更多部署方式见[启动器](devtools/launcher/README.md)。

## 独立示例

以下命令各自启动所需服务，无需预先启动星港。执行过 `uv sync --locked` 即可运行通信与身份验证示例，试玩听澜还要先构建网页。

| 想验证什么 | 在根目录执行 | 看哪里 |
| --- | --- | --- |
| 外部角色与玩家跨端续聊 | `uv run --frozen python -m examples.ac` | [演示岛](http://127.0.0.1:8720/game/)上点击听澜的气泡，邀请单独聊，再添加到 Link。[试玩与仅信箱模式](examples/ac/README.md) |
| 外部角色在重启后的身份与物资 | `uv run --frozen python -m examples.verify_directory` | 观察进程崩溃、节点重启和替换程序后的检查结果。[Directory 授权](apps/star-gateway/docs/directory/README.md) |
| SWP 通信与传输互通 | `uv run --frozen python -m examples.swp` | 终端查看 Human、Agent 和 World 通过 WebSocket、QUIC 及混合连接完成交互的结果 |
| 逐步查看协议消息 | `uv run --frozen python examples/swp/web_demo.py` | 打开终端打印的网址，逐步回放[四个终端点亮信标](examples/swp/README.md) |

[第三方 AC 接入](docs/ac/README.md) · [公开契约](docs/ac/profile-1.md) · [身份职责边界](apps/star-gateway/docs/directory/DESIGN.md) · [AC 设计与测试](specs/domains/ac/AD.md)

## 按规格开发与验证

从[规范索引](specs/index.md)找到领域。生效设计 AD 定义预期，测试设计 TD 将验收场景映射到具体测试。完成本机安装后，可以复验上面的离岛续聊流程。

```sh
uv run --frozen star-verify check
uv run --frozen star-verify trace AD-LINK/A2
pnpm exec playwright install chromium
uv run --frozen star-verify run AD-LINK/A2
```

要运行 CI 覆盖的行为测试，先执行 `pnpm --dir aui install --frozen-lockfile`，再执行 `uv run --frozen star-verify run --workspace`。配置独立的原版 SWP 后，`uv run --frozen star-verify run` 还会验证原版互通。报告写入 `test-results/verification/`。参见[验证与复验指南](devtools/verification/README.md)。

## 项目结构

| 目录 | 项目与职责 |
| --- | --- |
| `apps/` | [Gateway](apps/star-gateway/README.md) 提供模型 API、Hub 与身份授权，[Game](apps/star-game/README.md) 承载世界和 3D 客户端，[Link](apps/star-link/README.md) 提供个人助手和会话 |
| `apps/star-game/worlds/` | [星港](apps/star-game/worlds/harbor/README.md) 装配本地世界和常驻角色 |
| `packages/` | [Model](packages/star-model/README.md) 统一模型接口，[World Protocol](packages/star-world-protocol/README.md) 定义协议和 SDK，[Agent](packages/star-agent/README.md) 管理决策和执行，[World](packages/star-world/README.md) 预留 ECS 内核 |
| [aui/](aui/README.md) | 独立组件库、预览站和交互回答 SDK，见 [AUI 设计](specs/domains/aui/AD.md) |
| `devtools/` | [Launcher](devtools/launcher/README.md) 启动应用，[Verification](devtools/verification/README.md) 追溯和验证规格，[Observability](devtools/observability/README.md) 预留可观测性工具 |
| [specs/](specs/index.md) | 用户要求、设计决定、生效架构和测试设计 |
| [examples/](examples/README.md) 与 [benchmarks/](benchmarks/README.md) | 接入程序、SDK 打包、居民长期行为与传输评测 |
| [tests/](tests) 与 [docs/](docs/architecture.md) | 跨项目回归、互通测试、架构与验收。单项目测试随项目存放 |

[项目宪章](AGENTS.md) · [架构](docs/architecture.md) · [验收与复现](docs/acceptance.md) · [实现边界](docs/architecture-review.md)
