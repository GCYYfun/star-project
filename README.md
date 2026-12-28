# Star Space

在[潮生岛](http://127.0.0.1:8710/game/)与两位常驻居民相遇，离开游戏后在 [Star Link](http://127.0.0.1:8710/) 继续同一段关系。两个客户端共用身份、联系人和行动记录。世界与居民各自连接 SWP Hub。

[项目结构](#项目结构) · [启动器](devtools/launcher/README.md) · [查看功能表与居民主动交流的触发条件](docs/features.md) · [外部 AC 接入与跨端续聊](docs/ac/README.md)

**与独立 AC 相遇**　安装下方依赖并构建网页后，运行 `uv run --frozen python -m examples.ac`，在[演示岛](http://127.0.0.1:8720/game/)点击听澜的气泡。邀请单独聊、添加到 Star Link，再离岛继续对话。[试玩与仅信箱模式](examples/ac/README.md) · [公开契约](docs/ac/profile-1.md) · [设计与测试](specs/domains/ac/AD.md)

**验证外部 AC 的身份连续性**　运行 `uv run --frozen python -m examples.verify_directory`。它在独立岛屿中模拟 Agent 崩溃、节点重启和替换程序，检查同一角色的位置与物资。[Directory 接入与授权](apps/star-gateway/docs/directory/README.md) · [职责边界](apps/star-gateway/docs/directory/DESIGN.md)。下方的星港体验仍使用原有存档与接入流程。

**验证 Gateway 通信**　运行 `uv run --frozen python -m examples.swp`。[Human、Agent、World 示例](examples/swp/README.md)使用独立进程，覆盖 WebSocket、两种 QUIC 编码与混合连接。无需模型密钥或游戏存档。

## 先体验一次

1. 输入昵称或选择「游客进入」。用 WASD 移动，拖动转向，滚轮或双指缩放，M 看全岛，R 回正，J 打开航海旅记。也可直接点地标和角色。
2. 走近摆渡人，打个招呼，添加到 Star Link。告诉他「请记住，我们的暗号是蓝杉月」。一起放河灯，或邀请他结伴探险。
3. 关闭游戏。同一浏览器打开 Link，默认进入个人助手。选择摆渡人，问「还记得暗号吗？」。也可请助手联系守塔人，问「北湾栈桥还需要哪些材料？」。
4. 回岛发起共建，邀请同伴搜集材料。也可以授权居民向你提议工程，收到提议再决定是否开工。栈桥建成后，去北岸寻找遗迹。

在旅记的「居民」中查看决策来源、候选行动和结果。保持服务运行，即使所有人离线，居民仍会探索、补给、协商和履约。

## 本机启动

需要 Python 3.13+、uv、Node.js 22.18+ 和 pnpm 10。在仓库根目录执行。

```sh
uv sync --frozen
pnpm install --frozen-lockfile
pnpm build
uv run --frozen star-launcher up harbor --quic-port 8712 --quic-encoding pb1
```

默认离线运行，使用本地策略和示例对话。指定已有密钥文件可启用真实推理，也可用 `--openai` 从环境读取 `OPENAI_API_KEY`。下列命令替换上面的启动命令。

```sh
uv run --frozen star-launcher up harbor --openai-env /path/to/.env --quic-port 8712 --quic-encoding pb1
```

- OpenAI Responses 使用 `gpt-6.2-sol` 生成对话和工具调用。Decisions 使用 `gpt-6-luna` 判断意图和选择行动。密钥只由后端读取。当前问题、相关记忆、近期会话或决策所需的事实可能送往模型。
- 自主决策按角色限制在滚动 24 小时 12 次尝试，间隔至少 300 秒。只有多个可行动作且预算允许时才会征询模型。紧急情况、低置信度、超时与预算耗尽时由本地策略接手。**用户对话和模型网关的调用另计费**。
- 使用独立 HTTP 客户端时，在启动前设置 `STAR_GATEWAY_TOKEN`，作为本机网关的 Bearer 令牌。请单独生成，不能复用上游密钥。真实模型模式下若未设置，外部调用默认拿不到进程内的随机令牌。
- [服务就绪](http://127.0.0.1:8710/readyz)检查常驻连接。[模型配置](http://127.0.0.1:8710/api/runtime)显示当前模式。模型 HTTP 入口使用下一端口 8711。QUIC 可选，未传 `--quic-port` 时只启用 WebSocket。

## 按规格开发与验证

从[规范索引](specs/index.md)找到领域。生效设计 AD 定义预期，测试设计 TD 绑定可复现用例。以「玩家离岛后能否与同一居民续聊」为例，在根目录完成依赖安装后执行下列命令。

```sh
uv run --frozen star-verify check
uv run --frozen star-verify trace AD-LINK/A2
pnpm exec playwright install chromium
uv run --frozen star-verify run AD-LINK/A2
```

全量验证前还需运行 `pnpm --dir aui install --frozen-lockfile` 安装独立组件库。`star-verify run --workspace` 验证 CI 的行为范围。配置独立原版 SWP 后，`star-verify run` 包含原版互通。每轮结果写入 `test-results/verification/`。参见[如何排查偏差与复验](devtools/verification/README.md)。

## 项目结构

[项目宪章](AGENTS.md) · [规范索引](specs/index.md)

| 目录 | 项目与职责 |
|---|---|
| `packages/` | [Model](packages/star-model/README.md) 统一模型接口，[World Protocol](packages/star-world-protocol/README.md) 定义协议和 SDK，[Agent](packages/star-agent/README.md) 管理决策和执行。[World](packages/star-world/README.md) 预留 ECS 内核 |
| `apps/` | [Gateway](apps/star-gateway/README.md) 提供模型 API、Hub 与长期身份授权，[Game](apps/star-game/README.md) 承载世界和 3D 客户端，[Link](apps/star-link/README.md) 提供个人助手和会话 |
| `apps/star-game/worlds/` | [星港](apps/star-game/worlds/harbor/README.md) 包含常驻角色、世界配置和本地装配 |
| [aui](specs/domains/aui/AD.md) | 独立安装、构建与验证的 Svelte 组件库及预览站 |
| `devtools/` | [Launcher](devtools/launcher/README.md) 启动应用，[Verification](devtools/verification/README.md) 追溯和验证规格，[Observability](devtools/observability/README.md) 仍是预留骨架 |
| [specs](specs/index.md) | 用户要求、设计决定、生效架构和可执行的测试设计 |
| [benchmarks](benchmarks/README.md) | 居民长期行为与传输评测、适配器 |
| [examples](examples/README.md) | 独立接入程序、契约导出和 SDK 打包 |
| [tests](tests) 与 [docs](docs/architecture.md) | 跨项目回归、对端互通、浏览器流程、架构与验收。单项目测试随项目存放 |

本地单节点示例使用 `.star-space/` 保存数据。可以用 `--data` 隔离另一个世界。停机时不模拟，重启后处理已到期的任务。用另一浏览器时先在 Link 生成一次性配对码，请保留原身份的访问方式。离线消息在连接后补收。当前服务监听回环地址，未提供公网登录和手机系统推送。

[架构](docs/architecture.md) · [外部接入](docs/integration.md) · [验收与复现](docs/acceptance.md) · [实现边界](docs/architecture-review.md)
