# AUI

面向 Svelte 5 的助手交互与动效组件库。组件接收应用状态，向宿主报告用户操作。模型调用、权限判定、语音识别和任务执行由应用负责。

## 安装

<!-- aui:install -->
需要 Svelte `^5.57.3`。把当前版本的压缩包放在使用方项目根目录，执行以下命令。

```sh
pnpm add ./aui-0.0.1.tgz
```
<!-- /aui:install -->

## 第一个组件

```svelte
<script lang="ts">
  import { ThinkingOrb } from 'aui';
</script>

<ThinkingOrb state="searching" size={64} />
```

从 `aui` 按名称导入，样式随组件加载。组件支持服务端渲染，挂载后进行测量和绘制。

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

`Liquid.Item` 与 `LiquidItem` 对应同一组件。示例组件封装了预设场景，可单独导入。组件库首页按效果和任务环节展示组件组，使用文档逐个列出导出与属性。交互示例组合多个组件，不另计为导出。

## 如何组合 Agent 交互

[AUI Chat](http://127.0.0.1:5190/chat) 默认以 Release 展示 Star Model 的真实流式回答。先在服务端配置 `OPENAI_API_KEY`。进入真实页面会准备连接，发送时才请求推理。在「对话设置」切换 [Debug](http://127.0.0.1:5190/chat?mode=debug)，查看模型和回执，调节文字动效。环境准备、离线入口和数据范围见[接入说明](LIVE.md)。

[Interactive UI SDK 与 aui/1 至 aui/4 协议](INTERACTIVE.md) 提供 Agent 编写提示、流式编译、跨端帧、状态订阅、SWP 适配器和 Svelte 视图。无框架入口为 `aui/interactive`，渲染器从 `aui/interactive/renderer` 导入。从 [Web 接入指南](http://127.0.0.1:5190/docs/interactive)运行各模块的独立示例。在[组件文档](http://127.0.0.1:5190/docs/interactive-renderer)编辑回答内容，或在 Chat 中试试[旋转棱柱](http://127.0.0.1:5190/chat?demo=prism)、[分段几何](http://127.0.0.1:5190/chat?demo=geometry)、[波形图解](http://127.0.0.1:5190/chat?demo=visual)、[比较配图](http://127.0.0.1:5190/chat?demo=pictures)、[邀请草稿](http://127.0.0.1:5190/chat?demo=schedule)。另可输入「最早哪天有空？」和「比较一下空档」查看同一组示例数据的简答和只读比较。

同一条回答可以混排[预制组件](http://127.0.0.1:5190/docs/interactive/protocol#declarations)和[模型生成的交互程序](http://127.0.0.1:5190/docs/interactive/prompt)。用 `InteractiveRenderer.renderItem` [按需加载自定义模块](http://127.0.0.1:5190/docs/interactive/custom)。交互图在绘制前和分段追加时自动使用 [InteractiveLoading](http://127.0.0.1:5190/docs/interactive-loading)，也可从 `aui` 单独导入。

执行 `pnpm --dir aui sdk:interactive`，在 `aui/.svelte-kit/interactive-sdk/` 获取安装包、Agent 提示、JSON Schema、示例帧和[独立使用方](examples/interactive/README.md)。直接打开其中的 `interactive-demo.html`，可离线逐帧接收回答、编辑声明并对照文字结果。

使用 `ChatComposer` 接收输入。短暂等待用 `AgentActivity`，单项调用用 `ToolCall`，多步骤任务交给 `TaskPlan`。追问、访问授权和确认具体改动分别使用 `ChoiceRequest`、`PermissionRequest` 和 `ActionRequest`。在回答后附上引用或代码。

早期本地预览中的 `ToolGroup` 已并入 `TaskPlan`，`ActionPreview` 和 `ActionReceipt` 合并为 `ActionRequest`。需要诊断记录的宿主可读取 `task.events`，不再导出 `TaskTimeline`。示例和接入边界见[交互模式](PATTERNS.md)。

## 集成约定

- 为支持自动主题的组件设置祖先容器的 `data-theme="dark"` 或 `data-theme="light"`。Agent 控件的色彩随组件加载，也可继承宿主的 CSS `color-scheme`。通过 `paused` 暂停持续动效，保留当前内容与交互。
- 语音可视化接受振幅或媒体流。应用申请麦克风权限并在结束时释放音轨。听写和对话组件通过回调报告操作。
- 图片由应用提供。需要 WebGL 的材质和显影效果在不可用时保留宿主内容或普通图片。
- 检索结果使用 `SourceList`，传入应用审核过的链接。`CodeResult` 接收代码字符串，行号和自动换行不修改原文。
- 工具与审批组件只接收可展示的数据。操作前由宿主检查当前授权，收到真实结果后再更新回执。

## 开发与来源

在 Star Space 仓库根目录运行 `pnpm --dir aui install --frozen-lockfile` 和 `pnpm --dir aui dev` 启动文档站。组件维护、示例、测试和打包步骤见仓库中的 `aui/DEVELOPMENT.md`。

部分动效沿用 [Libraries.dev 的公开渲染实现](https://github.com/Jakubantalik/Libraries.dev/tree/3ea7a872c6d1e4ce0176c52925307891dde8d855/packages)。参阅[交互模式](PATTERNS.md)、[实现与范围](UPSTREAM.md)和[第三方声明](THIRD_PARTY_NOTICES.md)。
