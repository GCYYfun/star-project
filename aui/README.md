# AUI

Star Space 的 Svelte 5 动效与 AI 交互组件库。公开入口在 [src/lib/index.ts](src/lib/index.ts)，预览站在 [src/routes](src/routes/)。九组动效沿用 [Libraries.dev 开源包](https://github.com/Jakubantalik/Libraries.dev/tree/3ea7a872c6d1e4ce0176c52925307891dde8d855/packages)的渲染代码，用 Svelte 管理组件、插槽、交互和资源。另有三种可独立使用的模拟演示，以及接收外部数据的对应界面。详见[逐项对照与缺失能力](UPSTREAM.md)和[第三方声明](THIRD_PARTY_NOTICES.md)。

[交互模式与扩展指南](PATTERNS.md) 说明技术栈、实现原理与组件组合方式。[AI 任务状态示例](http://127.0.0.1:5190/guide#patterns) 可切换八种阶段，在本地模拟确认、拒绝、停止与重试。

## 本地预览

在仓库根目录执行。`aui` 保留独立的 pnpm 工作区和锁文件，工程的 Node、pnpm 版本见 [package.json](package.json)。

```sh
pnpm --dir aui install --frozen-lockfile
pnpm --dir aui dev --host 127.0.0.1 --port 5190
```

打开 [组件库](http://127.0.0.1:5190/)。按 `/` 搜索，进入任一条目可以切换参数、查看动效、复制 Svelte 用法和复位。右上角切换主题与播放。图集、融图和山景图位于 [static](static/)。这些预览图片不随组件包安装。复制 `LiquidImages` 或 `ImageGeneration` 的示例到其他应用时，请把 `/images/` 下的地址换成应用自己的图片地址。

### [Web 开发文档](http://127.0.0.1:5190/docs)

总览按 AI 交互、头像与状态、语音反馈、液态交互、光效与材质、图像与转场、输入可视化组织公共组件。按 `/` 搜索中文名或导出名。点击预览可操作组件、重置、查看主要属性、复制示例，或跳到对应参数面板。每份源码来自[实际运行的示例](src/routes/docs/examples/)，复制时导入路径会换为 `aui`。

### [AUI Chat](http://127.0.0.1:5190/chat)

体验真实问答请看[真实模型与 SWP 接入](LIVE.md)。在完整工作区运行 `pnpm --dir aui chat:live`，打开 [127.0.0.1:5198/chat](http://127.0.0.1:5198/chat)。自由提问时，模型选择文字、配图、条形图、函数曲线或可操作的控件。下面的普通预览继续使用本地示例。

[回答 SDK 与 aui/1 协议](ANSWER.md) 提供 Agent 编写提示、流式编译、跨端帧、SWP 适配器和 Svelte 视图。可以在[组件文档](http://127.0.0.1:5190/docs/answer-view)编辑回答内容，或在 Chat 中试试[波形图解](http://127.0.0.1:5190/chat?demo=visual)、[比较配图](http://127.0.0.1:5190/chat?demo=pictures)、[邀请草稿](http://127.0.0.1:5190/chat?demo=schedule)。另可输入「最早哪天有空？」和「比较一下空档」查看同一组示例数据的简答和只读比较。

执行 `pnpm --dir aui sdk:answer`，在 `aui/.svelte-kit/answer-sdk/` 获取安装包、Agent 提示、JSON Schema、示例帧和[独立使用方](examples/answer/README.md)。直接打开其中的 `answer-demo.html`，可离线逐帧接收回答、编辑声明并对照文字结果。

从顶部导航进入聊天页，点击头像切换助手，选择快捷提问后可以修改内容。按 Enter 发送，Shift+Enter 换行。加号可添加图片，麦克风可录制和试听语音。右上角可以新建对话、查看历史、暂停动效或切换主题。

[聊天页源码](src/routes/chat/)用 `BotAvatar`、`VoiceBeam`、`ThinkingOrb` 和 `ImageGeneration` 展示输入、等待和回复。回复来自本地示例，图片和录音不会上传。消息和草稿只保留在当前页面，离开或刷新后清空。

可以在空白对话中点击下列入口，也可以从组件文档直接体验。

- [工具调用](http://127.0.0.1:5190/chat?demo=tools) 检索组件目录。展开参数和结果，点击组件可另开文档。输入「搜索组件 ToolCall」可自行指定名称。
- [权限确认](http://127.0.0.1:5190/chat?demo=permission) 请求查看周五下午的示例日历。先拒绝，再点「重新回复」和「仅允许这一次」。只有本次同意后才会读取内置数据。
- [流式消息](http://127.0.0.1:5190/chat?demo=stream) 逐段接收短笺。用输入框右侧的停止按钮中断，已收到的正文可以复制。暂停动效时仍可接收文本。

这三条路径共用[本地任务控制器](src/routes/chat/runner.ts)。每轮回复单独持有请求和计时器，切换会话保留进度。实际接入时由宿主完成鉴权、执行、取消及接收数据。

### 试用交互

- [边光](http://127.0.0.1:5190/border-beam)里「原版示例」还原提示卡片、停止按钮和搜索框。「演示卡片」可以单独启停边光，「可输入」保留可编辑的表单。
- [粒子球](http://127.0.0.1:5190/thinking-orbs)可在桌面开启光标吸引，或选「状态标签」查看扫光。[头像](http://127.0.0.1:5190/bot-avatars)选「组合」，悬停或聚焦其中一个会切换成工作状态。另有「列表」和按词显示回复的「对话」。
- [语音](http://127.0.0.1:5190/voice)的三种容器分别提供可输入的聊天框、可暂停的计时器和按音量推进的示例文本。麦克风只提供振幅。可用 `voiceDemoLevel(performance.now() / 1000)` 复用演示的音量曲线。
- [液态交互](http://127.0.0.1:5190/gooey)中点击加号展开菜单，切换效果后可拖动滑块、拉弯文件卡或分别拖动两张照片。支持方向键。
- [声环](http://127.0.0.1:5190/voice-ring)的「状态对照」同时显示彩色和单色环的聆听与处理动画。「单个」模式可开启悬停弯曲。
- [转场](http://127.0.0.1:5190/distortion-waves)中「纵向」按 Confirm，「中心扩散」添加额度，「横向」自动播放到账通知，「斜向」按 Rewrite。四种场景只演示界面，不执行交易或提交文档。也可切换到「语音消息」。
- [金属](http://127.0.0.1:5190/liquid-metal)中，圆形按钮和输入栏的箭头会随指针弯曲。调节「邻近反射」可在搜索框、Auto 标签或 Plan 字形上对照变化。徽章保留原来的 45 × 25 尺寸。
- [图片显影](http://127.0.0.1:5190/image-generation)默认手动显示原版图集。可切到自动循环，或使用雪山、沙丘。重新生成会先恢复加载效果，3 秒后开始显影，图集会避开上一张。暂停时可在加载图和目标图片之间直接切换。

## 在另一个 Svelte 项目中使用

AUI 是本地私有包。先构建，再在使用方安装。下例使用仓库里 `apps/star-link/web` 和 `apps/star-game/web` 的目录深度，其他位置应调整相对路径。需要 Svelte `^5.57.3` 和支持 Svelte 包的构建工具。

```sh
# 在仓库根目录
pnpm --dir aui run package

# 切到使用方项目后
pnpm add aui@file:../../../aui
```

```svelte
<script lang="ts">
  import { BorderBeam, ThinkingOrb, VoiceRing } from 'aui';

  let busy = $state(true);
  let level = $state(0.4);
</script>

<BorderBeam active={busy} size="sm" colorVariant="ocean">
  <button onclick={() => busy = !busy}>
    {#if busy}<ThinkingOrb state="working" size={20} />{/if}
    {busy ? '停止' : '开始'}
  </button>
</BorderBeam>

<VoiceRing state="listening" {level} size={180} />
<input type="range" min="0" max="1" step="0.01" bind:value={level} aria-label="音量" />

<style>
  button {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 12px 24px;
    border: 0;
    border-radius: 32px;
  }
</style>
```

组件自带样式，不依赖预览站的全局 CSS、图标、字体或 React。支持服务端生成结构，挂载后开始测量和绘制。使用包入口的具名导出即可，`#lib` 是 AUI 源码内部别名。

## 组件

| 导出 | 常用输入和操作 |
| --- | --- |
| [AnswerView](src/lib/AnswerView.svelte) | 把 `aui/answer` 的 `AnswerRuntime` 作为 `runtime` 传入。通过 `onInput` 收取本地改值，`renderItem` 替换选定的展示组件。 |
| [AgentActivity](src/lib/AgentActivity.svelte) | AUI 组合组件。传入 `phase`、`label` 和可选的 `progress`，用默认插槽渲染正文，`actions` 放宿主按钮。公开类型为 `AgentPhase`、`AgentActivityProps`。 |
| [ToolCall](src/lib/ToolCall.svelte) | 传入 `name`、`status` 和可公开的文本摘要。支持 `bind:open`、成功结果插槽和失败时的 `onRetry`。 |
| [PermissionRequest](src/lib/PermissionRequest.svelte) | 传入 `title`、`scope`、`status` 和 `onDecision`。宿主校验 `allow` 或 `deny` 后更新状态。 |
| [StreamingMessage](src/lib/StreamingMessage.svelte) | 用 `text` 传入已接收的全部纯文本。由 `status` 控制光标、完成、中断或错误提示。 |
| [BorderBeam](src/lib/BorderBeam.svelte) | 包裹一个有尺寸的子元素。`size` 取 `sm`、`md`、`line`、`pulse-inner` 或 `pulse-outside`。`look` 切换 `glow` 与 `dither`，`active` 启停。 |
| [BorderBeamDemo](src/lib/showcase/BorderBeamDemo.svelte) | 用 `size` 选择示例。传 `card` 使用中性卡片，`active` 触发淡入与淡出。 |
| [ThinkingOrb](src/lib/ThinkingOrb.svelte) | `state` 控制九种粒子状态，`size` 支持 20、32、64。`dots`、`dotSize`、`speed` 控制密度、点径和速度。 |
| [ThinkingOrbLabel](src/lib/showcase/ThinkingOrbLabel.svelte) | `state` 自动选择标签和尺寸。可传 `label`、`compact` 切换文案与大小。 |
| [Liquid](src/lib/Liquid.svelte)、[LiquidItem](src/lib/LiquidItem.svelte) | 子项也可写作 `<Liquid.Item>`。`effect` 有 `morph`、`move`、`bend`、`melt`。用 `x`、`y`、`scale` 控制融合，移动和弯曲跟随子元素的 CSS 布局。融图时放入两个带图片的子项。自定义 SVG 滤镜用 `filter` snippet。 |
| [LiquidMenu](src/lib/liquid/LiquidMenu.svelte)、[LiquidSlider](src/lib/liquid/LiquidSlider.svelte) | `bind:open` 控制菜单，`onPick` 返回选项索引。滑块使用 `bind:value`（0 到 100）和 `onValueChange`。 |
| [LiquidCard](src/lib/liquid/LiquidCard.svelte)、[LiquidImages](src/lib/liquid/LiquidImages.svelte) | 卡片可传 `title`、`detail` 和 `icon`。用 `images={[urlA, urlB]}` 和 `alt={[textA, textB]}` 传入融图素材和说明。 |
| [VoiceBeam](src/lib/VoiceBeam.svelte) | `type` 为 `default`、`pill`、`mobile`。支持 `level`、`stream` 和 `motion`，AUI 提供 `processing` 扫光。跟随主题需传 `theme="auto"`。 |
| [VoiceBeamDemo](src/lib/showcase/voice/VoiceBeamDemo.svelte) | `type` 选择输入框、胶囊或手机。可传音量系数 `level`、演示起始秒数 `offset` 或已有的 `stream`。计时、模拟文字与按钮合并由组件处理。 |
| [VoiceRing](src/lib/VoiceRing.svelte)、[VoiceOrb](src/lib/VoiceOrb.svelte) | 彩色或单色声环与七种底层形态。`state` 为 `idle`、`listening`、`speaking` 或 `processing`。可传 `analyser`、`direction`（−1 到 1）和 `emotion`。 |
| [VoiceRingDemo](src/lib/showcase/VoiceRingDemo.svelte) | 四个声环共用模拟音量，支持 `level`、`stream` 和 `paused`。 |
| [DistortionWave](src/lib/DistortionWave.svelte) | 默认子内容与 `revealedContent` snippet 是转场两面。切换 `revealed`、调节 `scrub` 或用 `bind:this` 调用 `play()`、`reverse()`、`reset()`。 |
| [DistortionWaveDemo](src/lib/showcase/wave/DistortionWaveDemo.svelte) | `type` 可选 `vertical`、`center`、`horizontal` 或 `diagonal`。用 `autoPlay` 循环，`paused` 停止动效，`onView` 处理通知中的查看操作。 |
| [BotAvatar](src/lib/BotAvatar.svelte) | `type` 可取 [botAvatarTypes](src/lib/engines/bot-avatars/presets.ts) 中的 18 种形体。`state` 为 `default`、`working`、`sleeping`。可调整五种材质、表情和配饰。 |
| [BotAvatarDemo](src/lib/showcase/BotAvatarDemo.svelte) | 用 `variant` 选择 `team`、`roster` 或 `chat`，按需传入 `seeds` 固定眨眼和动作的时机。 |
| [MetalFxDemo](src/lib/showcase/MetalFxDemo.svelte) | `variant` 选 `circle`、`text`、`composer` 或 `badge`。输入型场景支持 `bind:value`、`onSend`。用 `reflection`、`glow`、`bend` 调整反光、辉光和形变。 |
| [MetalFx](src/lib/MetalFx.svelte)、[MetalText](src/lib/MetalText.svelte)、[MetalBadge](src/lib/MetalBadge.svelte) | 按钮、圆形、文字或徽章。`preset` 为 `chromatic`、`silver`、`gold`。`bend` 开启按钮悬停形变。 |
| [ImageGeneration](src/lib/ImageGeneration.svelte) | `images` 为图片地址或地址数组。`autoReveal` 循环播放，`revealed` 可受控切换。`onCycle`、`onImageError` 提供状态和失败原因。通过 `bind:this` 可调用 `triggerReveal()`、`triggerHide()`、`triggerRegenerate()`。 |
| [MagneticUI](src/lib/MagneticUI.svelte) | `x`、`y` 为 0 到 1，另可传磁极、角度与强度。 |
| [VoicePosition](src/lib/VoicePosition.svelte) | `angle` 为角度，`distance` 的单位为米，`level` 为音量。 |
| [MoodRecognition](src/lib/MoodRecognition.svelte) | 传入 `mood`、`score` 和归一化坐标 `x`、`y`。 |

## 模拟演示

[磁吸](src/lib/showcase/MagneticUIDemo.svelte)、[声源位置](src/lib/showcase/VoicePositionDemo.svelte)与[交互情绪](src/lib/showcase/MoodRecognitionDemo.svelte)可直接放入有宽度的容器。三个演示共用 `ShowcaseProps`，支持 `bind:paused` 及 `onPlayback(paused)`。右上角按钮与预览页播放状态联动。使用磁吸时按住拖动或按方向键，松开后回弹。声源和结账示例的状态按脚本循环。调整任一手动参数，预览和示例代码会一起切换到上表的数据接口。

```svelte
<script lang="ts">
  import { MagneticUIDemo, VoicePositionDemo, MoodRecognitionDemo } from 'aui';

  let paused = $state(false);
</script>

<MagneticUIDemo bind:paused />
<VoicePositionDemo bind:paused />
<MoodRecognitionDemo bind:paused />
```

## 运行边界

- 支持自动主题的组件读取就近的 `data-theme="light|dark"`、`.light` 或 `.dark`，再回退到页面和系统设置。持续动效默认跟随减少动态偏好，可显式传入 `paused`。转场使用 `reducedMotion="system|always|never"`。
- 官网固定深色的边光样例、思考状态标签、头像组和金属组合使用半透明背景或白色扫光。预览页为这些样例保留深色底板。单独使用时也建议放在深色背景上。
- 语音组件默认不申请权限。`level` 可传 0 到 1 的数字或取值函数。使用 `stream` 时，浏览器仅在本地分析声音，宿主负责申请和关闭音轨。在用户手势中调用 `getAudioContext()` 可恢复被浏览器暂停的音频上下文。[预览页](src/routes/microphone.svelte.ts)演示了权限拒绝、停止以及授权迟到的处理。
- 在支持 Canvas 2D、SVG 滤镜和现代 CSS 的浏览器中使用。金属材质需要 WebGL 2，图片着色器依赖 WebGL。不可用时分别保留宿主内容或普通图片。转场捕获和图片取色宜用同源或正确配置 CORS 的资源。
- 图片由应用提供。磁场、声源和情绪组件只显示输入值或模拟数据。包内没有付费插件、Studio、模型权重、传感器桥或识别服务。

## 验证

安装仓库根目录与 `aui` 的依赖后执行。浏览器验收会构建预览站和组件包，在独立 Svelte 页面验证 SSR、水合与交互，再逐页检查动态效果、媒体处理和小屏用法。

```sh
pnpm --dir aui check
pnpm --dir aui build
pnpm exec playwright install chromium
node --test tests/web/aui.test.mjs
uv run --frozen star-verify run aui
```

与上游固定版本逐帧比较、生成离线对照页和录制并排视频的方法见[对照记录](UPSTREAM.md)。验收依据见 [AD-AUI](../specs/domains/aui/AD.md) 和[测试设计](../specs/domains/aui/TD.toml)。
