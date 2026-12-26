# Libraries.dev 对照记录

核对日期为 2026-12-26，基准是 [main 的 3ea7a87](https://github.com/Jakubantalik/Libraries.dev/tree/3ea7a872c6d1e4ce0176c52925307891dde8d855)。网站公开预览的九个 UI 包都在仓库中。范围不包括整个商业产品。

## 怎么核对

1. 逐页查看[线上目录](https://libraries.dev/#components)和详情页的实际示例、控件与安装说明。[首页](https://github.com/Jakubantalik/Libraries.dev/blob/3ea7a872c6d1e4ce0176c52925307891dde8d855/sites/home/index.html)有视频缩略图，判断依据是详情页运行的组件。
2. 从 [sites/home](https://github.com/Jakubantalik/Libraries.dev/tree/3ea7a872c6d1e4ce0176c52925307891dde8d855/sites/home) 各 HTML 的模块脚本跟到下表的 src 入口，逐项检查导入、[workspace 锁文件](https://github.com/Jakubantalik/Libraries.dev/blob/3ea7a872c6d1e4ce0176c52925307891dde8d855/package-lock.json)与实际渲染文件。九个依赖都解析到本仓库 packages 下的对应目录。
3. [部署流程](https://github.com/Jakubantalik/Libraries.dev/blob/3ea7a872c6d1e4ce0176c52925307891dde8d855/.github/workflows/deploy-home.yml)先构建九个包再构建官网，该提交的 [Pages 部署成功](https://github.com/Jakubantalik/Libraries.dev/actions/runs/51624761566)。这些证据确认源码和预览的关联，不能证明某次缓存命中、每张视频或后续版本与本次构建逐字节相同。

## 逐项结果

| 线上入口 | sites/home/src 中的预览路径 | 上游包和版本 | 公开能力与边界 |
| --- | --- | --- | --- |
| [Border beam](https://libraries.dev/beam) | beam.tsx | border-beam 1.4.1 | 旋转、线、脉冲、Glow 与 Dither 公开。完成态允许传插件，Fall / Wave 插件需另外取得。 |
| [Thinking orbs](https://libraries.dev/orbs) | orbs.tsx | thinking-orbs 0.3.2 | 页面锁定 Weaving、Shaping 和 32px，包内九种状态与三档预设齐全。 |
| [Gooey](https://libraries.dev/gooey) | gooey.tsx → studio/gooey.tsx | liquid-gooey 0.2.2 | 公共 Liquid 提供 morph、move、bend、melt。操控示例属于站点。 |
| [Voice](https://libraries.dev/voice) | voice.tsx | voice-glow 0.5.0 | Glow、Dither、三种容器及 motion 接口公开。安装文案中的 processing 与包类型不符，扫动可由宿主驱动 motion。Mosaic、Dots、Lines 和情绪模型为另外加载的功能。 |
| [Voice ring](https://libraries.dev/voice-ring) | voice-ring.tsx | voice-ring 0.2.0 | Ring、Mono、四种状态和额外 VoiceOrb 形态在包中。接收方向和情绪值与自动检测有不同依赖。 |
| [Distortion waves](https://libraries.dev/waves) | distortion-waves.tsx → distortion-waves/Components.tsx | distortion-waves 0.1.0 | 公开控制器有 vertical、horizontal、center。网页的斜向示例是组合用法。 |
| [Bot avatars](https://libraries.dev/bots) | avatars.tsx | bot-avatars 0.2.2 | 18 种形体，5 种材质，眼睛、嘴和配饰。类型与预设里有待机、工作、睡眠三种状态，仓库首页写了四种。 |
| [Liquid Metal](https://libraries.dev/metal) | metal.tsx → examples/metal-examples-v2.tsx | metal-fx 2.0.11 | v2 有按钮、圆环、文字和徽章，锁文件另有旧版，详情页使用 v2 与 Paper Shaders。 |
| [Image generation](https://libraries.dev/image) | image.tsx | img-fx 0.5.2 | Three.js 渲染三种加载和显影预设，实际图片由调用方提供。没有图像生成服务。 |

详情页部分选项只是被预览界面禁用。查阅 [Orbs 控件](https://github.com/Jakubantalik/Libraries.dev/blob/3ea7a872c6d1e4ce0176c52925307891dde8d855/sites/home/src/orbs.tsx)与[包预设](https://github.com/Jakubantalik/Libraries.dev/blob/3ea7a872c6d1e4ce0176c52925307891dde8d855/packages/thinking-orbs/src/presets.ts)可复核。另一些确实不在公开包中，[Beam 扩展](https://github.com/Jakubantalik/Libraries.dev/blob/3ea7a872c6d1e4ce0176c52925307891dde8d855/sites/home/src/studio/beam-runtime.ts)和[Voice 扩展](https://github.com/Jakubantalik/Libraries.dev/blob/3ea7a872c6d1e4ce0176c52925307891dde8d855/sites/home/src/studio/pro-runtime.tsx)明确依赖外部运行时代码。AUI 不分发付费模块、Studio 配方或服务端实现。

## 三种模型的界面

[仓库说明](https://github.com/Jakubantalik/Libraries.dev/tree/3ea7a872c6d1e4ce0176c52925307891dde8d855#faq)、[模型协议](https://github.com/Jakubantalik/Libraries.dev/blob/3ea7a872c6d1e4ce0176c52925307891dde8d855/LICENSE-MODEL.md)与[网站条款](https://libraries.dev/terms)区分开源库、付费内容和设备模型。该版本未提交 Magnet.mfxl、VoicePosition.mfxl、MoodRecognition.json 及随附工具包。声源与情绪的网页演示也使用脚本模拟，见 [voice-position.tsx](https://github.com/Jakubantalik/Libraries.dev/blob/3ea7a872c6d1e4ce0176c52925307891dde8d855/sites/home/src/voice-position.tsx) 和 [mood-recognition.tsx](https://github.com/Jakubantalik/Libraries.dev/blob/3ea7a872c6d1e4ce0176c52925307891dde8d855/sites/home/src/mood-recognition.tsx)。AUI 的三个展示组件可接收调用方的数据，不包含模型、本地传感器桥或识别器。

## 代码来源

`src/lib/engines/<上游包名>/` 存放从上述版本的 `packages/<上游包名>/src/` 引入的渲染与物理代码，尽量保留原文件结构便于比较。去掉框架入口与 hooks，组件属性类型适配 Svelte，两个音频包共用一份 Web Audio 实现。组件、生命周期、预览站与业务事件在 Svelte 中实现。版权和第三方声明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

## 本地移植范围

[组件入口](src/lib/index.ts)导出 Svelte 5 组件和配套类型。以下按引擎所在目录列出直接用到的渲染实现，方便逐项追踪。

| 上游包 | Svelte 入口 | 引擎及适配 |
| --- | --- | --- |
| border-beam | [BorderBeam](src/lib/BorderBeam.svelte) | [CSS 生成器和脉冲](src/lib/engines/border-beam/)，为原有像素渲染器补充严格类型和暂停唤醒处理 |
| thinking-orbs | [ThinkingOrb](src/lib/ThinkingOrb.svelte) | [九种粒子几何](src/lib/engines/thinking-orbs/engine/registry.ts)和原版预设，重力交互按需加载 |
| liquid-gooey | [Liquid](src/lib/Liquid.svelte)、[LiquidItem](src/lib/LiquidItem.svelte) | [观察器、弹簧和几何](src/lib/engines/liquid-gooey/)，将原 TSX 里的调参与双图混合逻辑拆分为 TypeScript 和 SVG |
| voice-glow | [VoiceBeam](src/lib/VoiceBeam.svelte) | [VoiceDriver](src/lib/engines/voice-glow/voiceDriver.ts)与原版配色，支持在暂停状态下调节静态音量 |
| voice-ring | [VoiceRing](src/lib/VoiceRing.svelte)、[VoiceOrb](src/lib/VoiceOrb.svelte) | [七种几何构造器](src/lib/engines/voice-ring/engine/registry.ts)及音频跟随、形变、着色 |
| distortion-waves | [DistortionWave](src/lib/DistortionWave.svelte) | [WaveController](src/lib/engines/distortion-waves/controller.ts)和原始捕获、模型、渲染器，前后内容通过 Svelte snippet 提供 |
| bot-avatars | [BotAvatar](src/lib/BotAvatar.svelte) | [Sim 与 restPose](src/lib/engines/bot-avatars/engine.ts)、原始形状、材质和绘图 |
| metal-fx | [MetalFx](src/lib/MetalFx.svelte)、[MetalText](src/lib/MetalText.svelte)、[MetalBadge](src/lib/MetalBadge.svelte) | [共享渲染器](src/lib/engines/metal-fx/engine/renderer/)按材质分别保存帧，从 hooks 提取形变和文字反射 |
| img-fx | [ImageGeneration](src/lib/ImageGeneration.svelte) | [着色器与显影](src/lib/engines/img-fx/engine/)，异步载入，按实例隔离着色器和时序，处理失败、改源与暂停 |

### 复核源码

在 Star Space 根目录运行下面的命令。参数是本机已有的 Libraries.dev Git 仓库，需包含上方固定提交的 packages 文件。脚本使用 Git 对象读取基准，无需切换分支。

```sh
node aui/scripts/compare-upstream.mjs /path/to/Libraries.dev
```

[比较脚本](scripts/compare-upstream.mjs)只检查 AUI 引入的引擎 TypeScript 文件，去掉文件首尾空白和相对导入路径的 `.js`、`/index` 后比较其余文本。此版本共 107 个文件，其中 86 个一致、17 个有适配、4 个由其他路径的实现拆出。脚本打印每一处差异。这个数量用于定位改动，不衡量网站功能覆盖率或像素相似度。Svelte 封装及交互另由[浏览器验收](../tests/web/aui.test.mjs)覆盖。

### 复核渲染结果

[静帧对照脚本](scripts/compare-frames.mjs)把原版 React 组件与 Svelte 组件放在同一个 Chromium 页面中，逐像素比较两块 Canvas 的 RGBA 数据。会检查画布尺寸和非空像素，等头像材质就绪后再取样。两边均用深色主题、相同的输入参数和 1 倍像素密度。

| 入口 | [取样参数](scripts/frames.js) | 本次结果 |
| --- | --- | --- |
| ThinkingOrb | 减少动态，9 种状态，各 20、32、64 px | 27 组一致 |
| BotAvatar | 减少动态，固定种子，18 种外形及同一外形的 5 种材质 | 23 组一致 |
| VoiceOrb | 暂停，7 种形态 | 7 组一致 |
| VoiceRing | 暂停，Ring 和 Mono 分别检查空闲、聆听、处理、说话 | 8 组一致 |

这 65 组结论限于表中的静帧。其他组件、连续播放、交互时序和不同显卡上的 WebGL 结果不能由此推断。AUI 针对暂停和减少动态做了适配，例如静态底线从可见位置开始，暂停的 VoiceBeam 可用数值音量调节。Voice 的处理扫动使用公开 motion 接口自行实现。

运行前安装 Star Space 与 aui 依赖及 Playwright Chromium。使用上述提交的干净检出目录，需有三个对应包的 src 文件。脚本从上游项目解析 React 和 React DOM 18.3.1。若将这两个依赖装在独立目录，可把该目录作为第二个参数。AUI 的运行、构建、常规测试及发布内容都不需要 React。

```sh
node aui/scripts/compare-frames.mjs /path/to/Libraries.dev
```

### 动画和交互怎么比

[动态对照脚本](scripts/compare-motion.mjs)在独立的 Chromium 上下文中分别挂载基准提交的 React 组件和 AUI 的 Svelte 组件。示例取自上游详情页的运行入口，包含原来的脚本、样式和对应素材。共享输入包括容器尺寸、主题、字体、时间、种子、指针路径、音量和属性变更。上游有多行示例时，只显示当前行。两边各自负责测量、绘制和处理事件。

每个[场景](scripts/motion/scenarios.mjs)有多个取样时刻。时钟控制计时器、动画帧、CSS 与 Web Animations 进度，浏览器实际执行布局、事件派发、SVG 滤镜及 WebGL 绘制。比较的是浏览器合成后的整幅截图，按像素检查 RGB，另行比较点击目标、回调序列、采样音量、元素位置、转场进度和示例状态等适用字段。任何通道相差 1 都计为不同。每个场景要求两边都出现内容并有实际变化，波纹还要进入 WebGL 转场，图片必须完成显影。初始空白帧单列统计。

| 条目 | 场景数 | 每种像素密度的成对画面 | 主要检查点 |
| --- | ---: | ---: | --- |
| Border beam | 23 | 188 | 柔光、像素、脉冲、边线，打断淡入淡出，提示卡、搜索和停止按钮 |
| Thinking orbs | 20 | 129 | 九种几何、重力交互、粒子和标签扫光 |
| Gooey | 13 | 128 | 形变、拖尾、二图混合，菜单选择、滑块换向、卡片回弹和图片拖动 |
| Voice | 22 | 250 | 音量与处理态、输入、按钮合并、快速反向切换、计时和逐词排版 |
| Voice ring | 17 | 133 | Ring 与 Mono、七种球体、方向、音量、情绪、悬停和状态切换 |
| Distortion waves | 8 | 111 | 正反向、起点、按钮按压、内嵌光晕淡出、实时徽章、通知与文档 |
| Bot avatars | 28 | 212 | 轮廓与材质、待机、工作、睡眠、头像组淡入、悬停和对话逐词出现 |
| Liquid Metal | 11 | 97 | 圆形按钮、输入、指针形变、邻近反射、文字和徽章 |
| Image generation | 9 | 100 | 三种预设、加载、显影、保持、重置、连续改源和图集默认循环 |
| 合计 | 151 | 1,348 | 各运行一次 1× 与 2×，每次包括 16 组浅色背景对照 |

[声源位置和情绪演示](scripts/compare-showcases.mjs)使用 880 和 390 CSS px 两种宽度。每个宽度分别采样 26 和 24 次，包含暂停及恢复。比较的是官网的演示脚本和界面，不会打开设备。

[磁吸对照](scripts/compare-magnet.mjs)只在本地运行上游的桌面指针模拟。AUI 使用独立实现的弹簧、惯性和碰撞响应。两边使用同一块 320 × 432 CSS px 的模拟屏幕和七个控件。记录每个控件相对原位的中心位移和转角，位置误差为对应中心间的欧氏距离。松开后以所有中心距离原位都小于 1 CSS px 为回弹判据。报告用相同的简图画出两组位置。这个比较不覆盖官网实机视频、设备测量或模型推断。

本轮磁吸测试包含 21 个固定点、横向拖动和绕屏拖动，每 16 ms 记录一次，共 2,668 步。全部时刻的平均位移差为 1.24 CSS px。仅计按住的 1,035 步，平均位移差为 2.22 CSS px，平均角度差为 0.61°。最大单控件位移差为 30.72 CSS px，出现在横向拖动第 608 ms。两边回弹耗时之差最多为 16 ms。快速拖动的轨迹仍有可见差异。

### 本轮观测与判定

2026-12-26 在 macOS、Node.js 25.2.1 和 Chromium 149.0.7827.55 上完成。参考源码使用文首固定提交。1× 使用默认浏览器配置，2× 与录像通过 `AUI_WEBGL=metal` 使用 Metal。每次对照的两侧使用相同环境。判断依据为[交互模式与扩展指南](PATTERNS.md)中的输入、实现机制、可中断性与终态。

| 记录 | 观察结果 |
| --- | --- |
| 9 组动效 | 每种像素密度各 151 个场景，1,348 对采样画面的状态与 RGB 均一致。每次含 7 对尚未出现内容的金属效果起始帧 |
| 声源和情绪 | 两个宽度共 100 对采样画面和状态一致 |
| 独立连续回放 | 14 段共 51.4 秒。1,542 帧的可比状态及事件一致，1,520 帧 RGB 一致。波纹按钮 14 帧、头像对话 8 帧有色差，单通道最大差分别为 1 和 3，范围为 0–255 |
| 磁吸 | 比较位置、转角和释放后的回弹时间。快速换向仍有可见差距，见前一节 |

取样记录共 2,796 对，其中 2,782 对含可见内容。连续回放与静帧是独立试验。液态菜单曾在移动时出现边缘差异，查明原版在等圆角时使用原生 SVG 矩形，改用相同几何机制后重新回放。其余细微色差保留记录，不按个别帧调参。

对照命令对任何像素差异仍会返回非零状态，便于追溯原始画面。产品验收关注输入响应、渲染路径、操作结果、可中断性和降级。上述数据仅说明固定条件下的样本。AUI 自有的 `AgentActivity` 由[独立宿主和指南测试](../tests/web/aui.test.mjs)验证，未计入参考组件对照。

### 复现对照

在仓库根目录执行。使用支持直接运行可擦除 TypeScript 的 Node.js、pnpm 安装的项目依赖和 Playwright Chromium。上游检出目录需要包含九个包的源码、`sites/home/src`、页面和 `sites/home/public` 素材。若使用独立 React 目录，需能从该目录解析 React 和 React DOM 18.3.1。脚本不向 AUI 安装这两个包。

```sh
ref=/path/to/Libraries.dev
react=/path/to/react18
dir=test-results/aui/replay
node aui/scripts/compare-upstream.mjs "$ref"
node aui/scripts/compare-frames.mjs "$ref" "$react"
node aui/scripts/compare-motion.mjs "$ref" "$react" "$dir/motion"
DPR=2 node aui/scripts/compare-motion.mjs "$ref" "$react" "$dir/motion-2x"
WIDTH=880 node aui/scripts/compare-showcases.mjs "$ref" "$react" "$dir/showcases"
WIDTH=390 node aui/scripts/compare-showcases.mjs "$ref" "$react" "$dir/showcases-small"
node aui/scripts/compare-magnet.mjs "$ref" "$dir/magnet"
node aui/scripts/report.mjs "$dir"
```

发现差异后，脚本保留已采集的截图和 `results.json`，返回非零状态。可用 `ONLY='LiquidMenu|LiquidSlider'` 过滤场景并指定新的输出目录，保留原始证据。[离线报告](scripts/report.mjs)生成在 `$dir/index.html`。选择组件和场景后，可以并排或叠加查看，按左右方向键切换采样点。报告按固定间隔播放，真实取样时间显示在滑杆旁。

在支持 Metal 的 macOS 上复现本轮 2× 环境时，在两条 `DPR=2` 命令前加入 `AUI_WEBGL=metal`，脚本会检查实际 WebGL 渲染器。其他环境可用默认配置。

需要连续播放时，安装带 libx264 的 FFmpeg，再执行以下命令。[视频时间线](scripts/motion/reel.mjs)按每秒 30 帧独立运行 14 段操作，两份原始截图比完后才绘制指针标记和说明。编码后的 MP4 用来观察节奏，像素差请查看同目录下的 `timeline.json`。

```sh
DPR=2 node aui/scripts/compare-motion.mjs "$ref" "$react" "$dir/film" --video
node aui/scripts/report.mjs "$dir"
```
