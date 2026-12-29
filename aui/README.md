# AUI

AUI 是面向 **Svelte 5** 的助手交互与动效组件库。可以用它搭建消息输入框、展示工具进度、请求用户确认，也可以让一条流式回答同时包含文字、图表和可操作的控件。组件显示应用传入的状态，通过回调报告操作。模型调用、权限判定和任务执行由宿主应用负责。

| 我想做什么 | 准备什么 | 从哪里开始 |
| --- | --- | --- |
| 看组件、复制代码、试离线 Chat | AUI 源码、Node.js 和 pnpm | [启动预览站](#启动预览站) |
| 在 Chat 里向真实模型提问 | 完整的 Star Space 工作区、uv 和服务端密钥 | [启动真实问答](#启动真实问答) |
| 在自己的 Svelte 应用中使用组件 | AUI 压缩包和 Svelte 5 项目 | [安装组件包](#安装组件包) |
| 在其他客户端接收交互回答 | Interactive UI SDK | [接入交互回答](#接入交互回答) |

## 启动预览站

预览组件和离线对话只需前端依赖，**无需 Python、模型密钥或星港服务**。AUI 有独立的 pnpm 工作区和锁文件，即使在仓库根目录安装过依赖，也要单独安装一次。

先准备 [Node.js](https://nodejs.org/en/download) 和 [pnpm](https://pnpm.io/installation)。如果已有 npm，可以用 `npm install --global pnpm@10.24.0` 安装 pnpm。AUI 在 `package.json` 中声明了 Node.js `^25.2.1` 和 pnpm `^10.24.0`，首次安装时 pnpm 可能需要下载匹配的 Node.js 运行时。

在 Star Space 仓库根目录执行以下命令。**如果终端已在 `aui/`，跳过第一行**。若 Corepack 提示版本无效，见[安装排错](#corepack-无法识别-pnpm-版本)。

```sh
cd aui
pnpm install --frozen-lockfile
pnpm dev --host 127.0.0.1 --port 5190 --strictPort
```

看到 `Local: http://127.0.0.1:5190/` 后保持终端运行。按 **Ctrl+C** 停止。下次在 `aui/` 只需重新执行最后一行。在仓库根目录运行同一命令时，把 `pnpm dev` 换成 `pnpm --dir aui dev`，保留后面的参数。

| 打开 | 可以尝试 |
| --- | --- |
| [组件库](http://127.0.0.1:5190/) | 选择组件组，调整参数、恢复默认值、复制当前用法 |
| [使用文档](http://127.0.0.1:5190/docs) | 按导出名查属性、回调和完整示例 |
| [交互示例](http://127.0.0.1:5190/examples) | 体验多步任务、访问授权和操作确认 |
| [离线 Chat](http://127.0.0.1:5190/chat?demo=local) | 在本地试用输入框和示例任务，或直接打开[分段几何](http://127.0.0.1:5190/chat?demo=geometry)观察一条回答如何逐步绘图 |

**没配密钥时请从[离线 Chat](http://127.0.0.1:5190/chat?demo=local)进入。** 所有带 `?demo=` 的 Chat 链接都使用本地示例。普通的 `/chat` 默认显示真实问答界面，缺少密钥时发送会失败。要让普通入口也使用离线对话，可在 `aui/` 用下面的命令启动（macOS / Linux）。

```sh
AUI_CHAT_OFFLINE=1 pnpm dev --host 127.0.0.1 --port 5190 --strictPort
```

## 启动真实问答

AUI Chat 通过 SWP 调用 Star Model。它自行启动所需的本机通信服务，**不用运行 `star-launcher`**。请只在本机使用，避免把服务转发到局域网或公网。

### 1. 准备 Python 与 SWP

除了预览站所需的 Node.js 和 pnpm，还要安装 [uv](https://docs.astral.sh/uv/getting-started/installation/)。另开终端，进入完整的 **Star Space 仓库根目录**，确认这里有 `uv.lock` 和 `aui/`。运行以下命令，已经完成的安装步骤可以跳过。

```sh
uv python install 3.13
uv sync --locked
pnpm install --frozen-lockfile
pnpm --filter @star/swp build
pnpm --dir aui install --frozen-lockfile
```

### 2. 配置密钥

让启动进程读取已有的 `OPENAI_API_KEY` 环境变量，或在本机创建 `aui/live/.env.local`，按下面的格式填写一行。进程环境变量优先。该文件已被 Git 忽略，避免把密钥放到前端变量、命令行参数或网址中。

```dotenv
OPENAI_API_KEY=替换为自己的密钥
```

### 3. 选择一个入口

如果已经启动离线预览，先按 Ctrl+C 停止，并确认当前终端没有设置 `AUI_CHAT_OFFLINE=1`。以下两种方式都从**仓库根目录**运行，任选一种即可。

| 用途 | 启动命令 | 打开 |
| --- | --- | --- |
| 边开发边调试，进入 Chat 后预热连接 | `pnpm --dir aui dev --host 127.0.0.1 --port 5190 --strictPort` | [Release](http://127.0.0.1:5190/chat) · [Debug](http://127.0.0.1:5190/chat?mode=debug) |
| 先构建站点，启动时就准备连接 | `pnpm --dir aui chat:live` | [Release](http://127.0.0.1:5198/chat) · [Debug](http://127.0.0.1:5198/chat?mode=debug) |

可以试着问「振幅和频率各影响什么？想自己试几组数据。」按 **Enter** 发送，**Shift+Enter** 换行。打开「对话设置」切换到 Debug，可检查模型名、SWP 回执与回答结构。切换界面会保留草稿、回答和控件状态，刷新页面会清空会话。

- 打开页面只准备连接。发送或重新回复才会请求推理。默认模型是 `gpt-6-luna`，文字先行模式每轮最多两次推理，分别计费。失败后由用户手动重试。
- 请求包含当前文字、思考程度，以及本对话最近最多四轮成功问答的文字内容，其中可能包含控件读数。附件和语音仅供离线演示，真实问答不会上传文件或录音。
- 可用 `AUI_CHAT_MODEL` 指定可用模型，`AUI_CHAT_PORT` 调整独立服务端口。服务端配置、预热和数据范围详见仓库中的 [AUI Chat 接入说明](LIVE.md)。

## 安装组件包

**从源码打包**时，在已安装依赖的 `aui/` 目录执行以下命令。它会构建组件、检查文档并在当前目录生成 `.tgz` 文件。已经拿到压缩包的使用方可以跳过这一步。

```sh
pnpm pack
```

<!-- aui:install -->
需要 Svelte `^5.57.3`。把当前版本的压缩包放在使用方项目根目录，执行以下命令。

```sh
pnpm add ./aui-0.0.1.tgz
```
<!-- /aui:install -->

### 第一个组件

把下面的代码放进应用的一个 `.svelte` 页面。先在输入框里写一句话并发送。页面会显示刚才的文字并清空草稿，整个过程只使用本地状态。

```svelte
<script lang="ts">
  import { ChatComposer } from 'aui';

  let draft = $state('');
  let lastMessage = $state('');

  function send(text: string) {
    lastMessage = text;
    draft = '';
  }
</script>

<ChatComposer bind:value={draft} onSend={send} />
{#if lastMessage}
  <p>刚才发送了「{lastMessage}」</p>
{/if}
```

按名称从 `aui` 导入，样式随组件加载。组件支持服务端渲染，挂载后进行测量和绘制。接入真实服务时，在 `onSend` 中把用户输入交给应用自己的请求逻辑。完整属性和回调见 [ChatComposer 文档](http://127.0.0.1:5190/docs/chat-composer)。

## 组件索引

<!-- aui:catalog -->
| 分类 | 公开导出 |
| --- | --- |
| 对话输入 | `ChatComposer`、`ThinkingLevel`、`Dictation`、`VoiceMode` |
| 执行进度 | `AgentActivity`、`TaskPlan`、`ToolCall` |
| 提问与确认 | `ChoiceRequest`、`PermissionRequest`、`ActionRequest` |
| 回复内容 | `InteractiveRenderer`、`InteractiveLoading`、`StreamingMessage`、`SourceList`、`CodeResult` |
| 个人助手 | `XingLingAvatar`、`XingLingPicker` |
| 头像与状态 | `BotAvatar`、`ThinkingOrb`、`ThinkingOrbLabel` |
| 语音反馈 | `VoiceBeam`、`VoiceRing`、`VoiceOrb` |
| 液态交互 | `Liquid`、`LiquidItem`、`LiquidMenu`、`LiquidSlider`、`LiquidCard`、`LiquidImages` |
| 光效与材质 | `BorderBeam`、`MetalFx`、`MetalText`、`MetalBadge` |
| 图像与转场 | `ImageGeneration`、`DistortionWave` |
| 输入可视化 | `MagneticUI`、`VoicePosition`、`MoodRecognition` |
| 示例组件 | `BotAvatarDemo`、`VoiceBeamDemo`、`VoiceRingDemo`、`BorderBeamDemo`、`MetalFxDemo`、`DistortionWaveDemo`、`MagneticUIDemo`、`VoicePositionDemo`、`MoodRecognitionDemo` |
<!-- /aui:catalog -->

`Liquid.Item` 和 `LiquidItem` 指向同一组件。`*Demo` 组件包含可直接运行的预设。首页按任务和效果分组，[组件文档](http://127.0.0.1:5190/docs)按公开导出组织。

### 怎样组合一次对话

| 阶段 | 使用的组件 |
| --- | --- |
| 接收输入 | 用 `ChatComposer` 保留草稿，按需加入听写和思考程度选择 |
| 展示执行进度 | 短暂等待用 `AgentActivity`，单项调用用 `ToolCall`，多步任务用 `TaskPlan` |
| 等待用户决定 | `ChoiceRequest` 收集选择，`PermissionRequest` 请求权限，`ActionRequest` 确认具体改动并展示回执 |
| 显示回答 | 用 `StreamingMessage` 展示增量文字，`InteractiveRenderer` 渲染交互内容，按需附上 `SourceList` 或 `CodeResult` |

早期预览中的 `ToolGroup` 已并入 `TaskPlan`，`ActionPreview` 和 `ActionReceipt` 已合并为 `ActionRequest`。需要诊断记录时读取 `task.events`，不再导出 `TaskTimeline`。更多组合见[交互模式](PATTERNS.md)。

## 接入交互回答

[Interactive UI SDK](INTERACTIVE.md) 覆盖 `aui/1` 至 `aui/4` 的编写提示、流式编译、跨端帧、状态订阅和 SWP 适配器。无框架入口是 `aui/interactive`，Svelte 渲染器从 `aui/interactive/renderer` 默认导入。

- 在 [Web 接入指南](http://127.0.0.1:5190/docs/interactive)运行各模块的独立示例，或在[渲染器文档](http://127.0.0.1:5190/docs/interactive-renderer)编辑回答。
- 在离线 Chat 试试[旋转棱柱](http://127.0.0.1:5190/chat?demo=prism)、[波形图解](http://127.0.0.1:5190/chat?demo=visual)、[比较配图](http://127.0.0.1:5190/chat?demo=pictures)和[邀请草稿](http://127.0.0.1:5190/chat?demo=schedule)。在同一份样例日程上，还可问「最早哪天有空？」和「比较一下空档」。
- 一条回答可以混排[预制组件](http://127.0.0.1:5190/docs/interactive/protocol#declarations)和[交互程序](http://127.0.0.1:5190/docs/interactive/prompt)。通过 `InteractiveRenderer` 的 [`renderItem`](http://127.0.0.1:5190/docs/interactive/custom) 按需加载自定义模块。绘制前和分段追加时默认显示 [InteractiveLoading](http://127.0.0.1:5190/docs/interactive-loading)。

要把示例带到离线环境，在 `aui/` 执行 `pnpm sdk:interactive`。产物位于 `.svelte-kit/interactive-sdk/`，包含组件包、Agent 提示、JSON Schema、示例帧和[独立使用方示例](examples/interactive/README.md)。直接打开其中的 `interactive-demo.html`，选择「波形图解」并点击「分步回放」，把频率调到 3 Hz，检查两秒内是否显示 6 个周期。

## 集成约定

- 在祖先容器上设置 `data-theme="dark"` 或 `data-theme="light"` 切换自动主题。Agent 控件也可继承宿主的 CSS `color-scheme`。用 `paused` 暂停持续动效。
- 应用负责申请麦克风权限、向语音组件传入振幅或媒体流，并在结束时释放音轨。语音识别由宿主实现。
- 预览站的图片不随组件包分发。复制示例时替换 `/images/` 路径。依赖 WebGL 的材质或显影效果在不可用时保留宿主内容或普通图片。
- 向 `SourceList` 传入已审核的链接。`CodeResult` 的行号和自动换行不会改写原始代码。
- 工具与审批组件只接收可展示的数据。宿主在执行前核对当前授权，收到真实结果后再更新回执。

## 构建、验证与排错

在 `aui/` 执行以下命令。构建会同时检查公开 API、示例和本文的自动生成内容。

```sh
pnpm check
pnpm build
pnpm preview --host 127.0.0.1 --port 4190 --strictPort
```

构建预览地址为 [127.0.0.1:4190](http://127.0.0.1:4190/)，也能打开[离线 Chat](http://127.0.0.1:4190/chat?demo=local)。要运行浏览器测试，先完成上面的 Python 和 SWP 安装，在仓库根目录执行 `pnpm exec playwright install chromium`，然后运行 `pnpm --dir aui test`。

### Corepack 无法识别 pnpm 版本

单独使用 `aui/` 源码时，部分 Corepack 版本会把 `pnpm@^10.24.0` 判为无效版本，报 `Invalid package manager specification`。遇到这一错误，在 `aui/` 显式指定版本即可，无需修改 `package.json`。

```sh
corepack pnpm@10.24.0 install --frozen-lockfile
corepack pnpm@10.24.0 dev --host 127.0.0.1 --port 5190 --strictPort
```

### 启动和发送问题

| 现象 | 处理方法 |
| --- | --- |
| 启动时报端口占用 | `--strictPort` 会让启动失败，方便发现端口冲突。把 `--port 5190` 改为可用端口，打开终端实际打印的地址 |
| 只看到离线示例 | 去掉网址中的 `demo` 参数，确认没有设置 `AUI_CHAT_OFFLINE=1`，重启后访问 `/chat` |
| 发送时模型不可用，或独立服务拒绝启动 | 检查 `aui/live/.env.local` 和同名环境变量。缺少密钥时，开发和预览服务在发送时返回 503，独立服务在启动时就会报错 |
| 提示不支持模型提供方 | 移除旧的 `AUI_CHAT_PROVIDER=codex` 设置。当前仅支持 `responses`，使用 Star Model 直连 |
| 找不到 SWP 或 Python 依赖 | 在完整仓库根目录重新执行 `uv sync --locked` 和 `pnpm --filter @star/swp build`。只有 AUI 的工作树可用 `STAR_SWP_WORKSPACE` 指向已安装依赖的完整仓库绝对路径 |
| 修改协议后服务端行为没有变化 | `pnpm dev` 启动时会先生成供服务端使用的组件包。修改协议或 Agent 适配器后重启开发服务 |

## 开发与来源

在源码仓库中可查阅[组件开发与验收](DEVELOPMENT.md)、[真实问答配置](LIVE.md)和[独立使用方示例](examples/interactive/README.md)。组件压缩包内附[交互模式](PATTERNS.md)和 [Interactive UI 协议](INTERACTIVE.md)。

部分动效沿用 [Libraries.dev 的公开渲染实现](https://github.com/Jakubantalik/Libraries.dev/tree/3ea7a872c6d1e4ce0176c52925307891dde8d855/packages)。参阅[实现与范围](UPSTREAM.md)和[第三方声明](THIRD_PARTY_NOTICES.md)。
