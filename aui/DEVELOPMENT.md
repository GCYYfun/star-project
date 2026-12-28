# AUI 组件开发与验收

[组件与安装](README.md) · [公共入口](src/lib/index.ts) · [交互模式](PATTERNS.md) · [参考实现](UPSTREAM.md)

## 维护目录

- 从 [公共入口](src/lib/index.ts) 导出组件和公开类型。一个具名组件只归入一个分类，复用已有分类。带完整预设内容的 `*Demo` 导出归入示例组件。
- 在[组件索引](src/routes/docs/registry.ts)填写中文名、用途、文档主分类和唯一的所属组件组。首页和详情侧栏按[组件组](src/routes/catalog.ts)排序，文档、相邻页与 Chat 检索按公开组件排序。构建会检查重复或失联的条目。
- 预览页使用 [StageFrame](src/routes/ui/StageFrame.svelte)。按钮组 [Choices](src/lib/internal/Choices.svelte) 和滑杆 [ParameterRange](src/lib/internal/ParameterRange.svelte) 由演示页与 XingLingPicker 共用。Agent 组件的可选初始值在[参数表](src/routes/agentOptions.ts)声明，受实际示例的 `initial` 类型约束。示例在 `$props()` 中声明 `initial` 的字符串默认值。复制时只替换默认值和流式示例的 `rate = undefined`，保留完整属性类型与交互逻辑。切换组件和初始条件会清理上一次示例，调速只改变后续文字。
- 为每个组件提供一份[可运行示例](src/routes/docs/examples/)，文件名与公开导出一致。页面和复制功能使用同一份源码，示例只从公共入口导入组件。需要替换的站内图片和站点路径应注明。
- [Interactive UI 模块目录](src/routes/docs/interactive/catalog.ts)逐项对应 `package.json` 的公开子路径。增加模块时补齐[参考说明](src/routes/docs/interactive/reference.ts)和[同名示例](src/routes/docs/interactive/samples/)，核对[协议与接入文档](INTERACTIVE.md)。渲染器复用组件详情，其他模块各有一个独立的可运行示例。构建会核对子路径、路由和示例清单。
- 在 `aui` 目录运行 `pnpm docs:sync`，检查 [API 快照](src/routes/docs/api.generated.json) 和 README 的变更。在[属性说明](src/routes/docs/reference.ts)补齐用途，类型和必填状态由包声明提供。复查新增、删除、类型收窄与必填项变化对消费方的影响。执行 `pnpm check` 与 `pnpm build` 验证文档和示例。
- 导航、页头、检索和相关链接复用 [ui](src/routes/ui/) 下的站点组件。调参、重置、复制与对应对象放在一起。跨页跳转用链接，站点控件不加入公共导出。

## 本地打包

在仓库根目录执行 `pnpm --dir aui pack`。构建与打包会检查组件声明、目录、属性快照和示例文件的一致性。用空白 Svelte 项目安装生成的压缩包，按快速开始核对渲染与类型。确认包名、版本、项目许可证、第三方声明和发布渠道后再单独进行发行操作。

## 本地预览

在仓库根目录执行。`aui` 保留独立的 pnpm 工作区和锁文件，工程的 Node、pnpm 版本见 [package.json](package.json)。

```sh
pnpm --dir aui install --frozen-lockfile
pnpm --dir aui dev --host 127.0.0.1 --port 5190
```

[组件库](http://127.0.0.1:5190/)直接展示视觉动效、Agent 交互和输入可视化。进入任一组切换子类、调参、复位和复制当前用法。[使用文档](http://127.0.0.1:5190/docs)按公开导出展开属性、回调和完整示例。[交互示例](http://127.0.0.1:5190/examples)和离线 Chat 共用本地任务执行逻辑，支持安排会议、审阅改动、检索组件、日历授权、流式写作和八种交互回答。图集、融图和山景图位于 [static](static/)。这些预览图片不随组件包安装。复制 `LiquidImages` 或 `ImageGeneration` 的示例到其他应用时，请把 `/images/` 下的地址换成应用自己的图片地址。

### 选择 Agent 组件

[目录](src/routes/catalog.ts)定义四个使用环节。[文档注册表](src/routes/docs/registry.ts)将每个导出映射到其中一组。回复内容含四个子类，其余三组各有三个可切换示例。输入栏内的思考菜单用 `controlFor` 指向所属组件，保留独立的属性文档和搜索入口。

| 组件组 | 子类 | 可验证的交互 |
| --- | --- | --- |
| [Composer · 对话输入](http://127.0.0.1:5190/agent-input) | 消息输入框、听写、语音对话 | 保留草稿切换思考程度，听写后插入，开始或打断语音 |
| [Activity · 执行进度](http://127.0.0.1:5190/agent-progress) | 状态提示、任务计划、工具调用 | 展开步骤和工具，暂停与继续，失败后重试 |
| [Requests · 提问与确认](http://127.0.0.1:5190/agent-decisions) | 追问选择、权限确认、操作确认 | 跳过冲突选项，授权一次，审阅差异，核对结果 |
| [Responses · 回复内容](http://127.0.0.1:5190/agent-messages) | 交互回答、流式消息、引用来源、代码与差异 | 调参数、改选时段、调速、停止、展开引用、复制代码 |

可以直接打开 [Agent 交互总览](http://127.0.0.1:5190/?category=agent)。交互示例、快捷入口和消息生成使用[同一份场景定义](src/routes/chat/scenes.ts)。在示例下方点击组件名，可回到对应的预览和参数。

例如[查看来源](http://127.0.0.1:5190/agent-messages?component=source-list)通过 `component` 指定打开的子类。[带工具的计划](http://127.0.0.1:5190/agent-progress?component=task-plan&preset=tools)还通过 `preset` 指定了初始参数。流式消息的 `speed` 会同步到地址栏和示例代码。头像用 `?series=xingling` 选择星灵系列。接入应用时请将站内演示链接换成宿主审核过的来源。

### 从早期预览迁移

[ADR-AUI-0013](../specs/domains/aui/adrs/ADR-0013.md)合并了四个开发期导出。使用过这些本地预览的项目需要更新导入。旧文档地址和画廊深链接会跳到对应示例，事件类型与任务归约器保持不变。

| 原组件 | 迁移方式 |
| --- | --- |
| `ToolGroup` | 将调用列表传给 `<TaskPlan task={{ ...plan, tools }} />`。单项独立显示时直接用 `ToolCall`。 |
| `TaskTimeline` | 开发工具可遍历 `task.events`。参照[事件回放示例](src/routes/docs/LifecycleExample.svelte)。 |
| `ActionPreview` | 改用 `ActionRequest` 的 `state={{ status: 'waiting_approval', action }}`，通过 `onDecision` 与 `onEdit` 上报对应动作。 |
| `ActionReceipt` | 在原位置更新同一 `ActionRequest`，先传 `submitted` 和原动作，再传 `state={{ status: 'resolved', receipt }}`。结果未知时用 `onCheck` 查询。 |

### 星灵系列

依据 [ADR-AUI-0015](../specs/domains/aui/adrs/ADR-0015.md)，开发包中星灵系列的旧导入已移除。使用 `XingLingAvatar`、`XingLingPicker` 和对应的 `XingLingAvatarProps`、`XingLingPickerProps`。类型改用 `XingLingTone`、`XingLingMotif`，预设和选项改用 `xingLingBot`、`xingLingTones`、`xingLingMotifs`。已保存的网页链接会跳转至新地址，代码需要更新导入和使用处。颜色值 `mint` 仍表示薄荷色。

[星灵演示](http://127.0.0.1:5190/bot-avatars?series=xingling)与经典系列使用相同的尺寸、状态按钮和速度滑杆。常用尺寸为 32、64、96 和 144 像素，需要其他尺寸时直接向头像传入 `size`。在[形象设计](http://127.0.0.1:5190/docs/xing-ling-avatar#design)查看四瓣轮廓、光影与配饰的设计依据。

[ADR-AUI-0016](../specs/domains/aui/adrs/ADR-0016.md) 增加六种 Agent 动作。传入原来的 `state` 值仍然有效。详细选择器的 `bind:state` 变量需要使用 `XingLingState`，以接收全部选项。具体映射见[个人形象与增量文字](PATTERNS.md#个人形象与增量文字)。

### [Web 开发文档](http://127.0.0.1:5190/docs)

按 `/` 搜索中文名或导出名。点击预览可操作组件、重置、核对属性和回调、复制示例，或跳到对应参数面板。每份源码来自[实际运行的示例](src/routes/docs/examples/)，复制时导入路径会换为 `aui` 或相应的公开子路径。

#### [Interactive UI](http://127.0.0.1:5190/docs/interactive)

按[预制组件](http://127.0.0.1:5190/docs/interactive/protocol#declarations)、[模型生成](http://127.0.0.1:5190/docs/interactive/prompt)、[自定义模块](http://127.0.0.1:5190/docs/interactive/custom)查找用法。前两项决定模型可以输出什么，第三项决定应用如何展示。自定义模块示例中的采样图只在首次选用时加载，滑块和读数保留默认渲染。复制时保留两个文件的相对位置。

在[回复内容](http://127.0.0.1:5190/agent-messages?component=interactive-renderer)或[渲染器文档](http://127.0.0.1:5190/docs/interactive-renderer)切换时长换算、正方形面积、波形图解、条形比较、比较配图、邀请草稿、旋转棱柱和分段几何。展开“编辑回答内容”可改动本轮声明。搜索 Interactive UI、Intelligent UI 或模块路径可找到同一个渲染器。

从文档点击“在 Chat 中体验”可直接启动所选预设。也可在离线 Chat 的“更多提问 → 交互回答”中选择，或在[交互示例](http://127.0.0.1:5190/examples?demo=geometry)里切换和重新开始。示例链接使用本地消息源，始终加载该预设的初始内容。页脚可调文字速度。

- [旋转棱柱](http://127.0.0.1:5190/chat?demo=prism)按 `aui/3` 接收，程序闭合后图形出现。在讲解结束前用鼠标、触控或方向键旋转，将底面边数从 5 改为 6，棱数应从 15 变成 18。完成后复制回复，核对当前读数。
- [分段几何](http://127.0.0.1:5190/chat?demo=geometry)按 `aui/4` 接收。在首段把宽度调到 2 并旋转长方体。椭球出现后应保留视角，最后计算出的两个体积分别为 2.40 和 1.26，占比 52.36%。提前停止应保留当前画面并冻结输入。重新回复从初始宽度 1.6 开始。

在[流式编译器](http://127.0.0.1:5190/docs/interactive/compiler)中修改份数再接收剩余内容，核对总页数采用新值。在[运行时](http://127.0.0.1:5190/docs/interactive/runtime)改选时段，查看纯文本，然后停止接收，核对保留选择且无法再改选。在[回答协议](http://127.0.0.1:5190/docs/interactive/protocol)中先改半径再追加面积，核对第二段沿用第一段的状态。以上示例都在本机使用固定数据。

### [AUI Chat](http://127.0.0.1:5190/chat)

[聊天页](src/routes/chat/)在本机默认进入 Release。按[接入说明](LIVE.md)准备 Star Model 与 SWP。用户发送后真实推理，可停止、追问与重新回复。右上角「对话设置」可切换到 [Debug](http://127.0.0.1:5190/chat?mode=debug) 查看回执和首段耗时，并更改文字动效。切换不重启对话。

### [离线 Chat 示例](http://127.0.0.1:5190/chat?demo=local)

以下操作使用本地示例，无需模型登录。Chat 默认使用环身光环。点击头像旁的调节按钮，从五种颜色和五款造型中自由组合。主页、消息与语音共用形象。欢迎页的动态背景跟随形象换色，可用右上角的播放按钮暂停。进入对话后，背景退场。

打开[日历授权](http://127.0.0.1:5190/chat?demo=permission)，观察星灵从思考转为等待。点“仅允许这一次”，观察光环展开和文字生成。打开[语音对话](http://127.0.0.1:5190/chat?demo=voice)并点“语音示例”，无需麦克风即可体验聆听、思考、说话与打断。

在 [Bot Avatars 的星灵系列](http://127.0.0.1:5190/bot-avatars?series=xingling) 调整配色、配饰、状态、尺寸和速度，预览区和代码只展示当前组合。可切回经典系列。[个人助手分类](http://127.0.0.1:5190/docs?group=personal)用下拉菜单切换当前组件。

- 快捷任务会直接开始。「更多」中的草稿选项只填入输入框。手动输入或填入草稿后，按 Enter 发送，Shift+Enter 换行。思考程度有快速、标准、深入三档，演示用等待时间体现差异。每轮保存发送时的选择。
- 输入栏默认只有一行。文字放不下、按 Shift+Enter 或添加附件后，编辑区移到操作行上方。长文在框内滚动，删减内容或移除附件后自动收回。可以在展开过程中直接删回上一行，光标会跟随草稿移动。暂停动效后立即完成布局切换。
- 点击右下角的档位名称切换思考程度。麦克风用于听写，确认后把文字插入草稿。空输入时点声波图标进入语音对话。输入文字或添加附件后，同一位置换成发送箭头。语音对话独立成轮，可以打断。开始识别需要浏览器支持本机中文识别，朗读只使用本机中文语音。两种入口都能选择不使用设备的示例。录音入口在加号菜单里。
- 在加号菜单点「添加图片或文件」可一次多选，也可将文件拖入输入栏或粘贴剪贴板中的图片和文件。点击缩略图或文件名打开[附件预览](http://127.0.0.1:5190/chat?demo=preview)，按 Escape 关闭。附件过多时用滚动或两侧箭头浏览。切换对话会保留各自的草稿，发送后可以在消息中继续预览，文件卡片右侧保留下载图标。Chat 只在本页保留这些文件，刷新后清空。
- 在加号菜单点「模拟多附件上传」，或直接打开[上传示例](http://127.0.0.1:5190/chat?demo=upload)。三个附件会同时开始，排期.csv 首次失败。点进度环取消单项，点回转箭头重试，点右上角的 × 移除。点加号旁的异常数量可定位到未完成项。上传期间可继续编辑或切换会话，所有保留项完成后仍需主动发送。用户选入的文件只在本页模拟进度。
- 在 Chat 底部切换文字动效与速度，回复途中可调到 0.5× 至 2×。[慢速淡入示例](http://127.0.0.1:5190/chat?demo=stream&effect=fade&speed=0.75)使用 0.75×。打开[流式消息](http://127.0.0.1:5190/docs/streaming-message)可对比同一句话的五种效果。偏好减少动态时可用右上角的播放按钮开启预览。

回复来自本地示例。图片和录音不会上传。消息和草稿只保留在当前页面，离开或刷新后清空。

可以在空白对话中点击下列入口，也可以从组件文档直接体验。要看完整任务，点[安排会议](http://127.0.0.1:5190/chat?demo=meeting)。

- [查找组件](http://127.0.0.1:5190/chat?demo=tools) 检索组件目录。直接从回复打开文档，展开调用可以查看输入和结果。输入「搜索组件 ToolCall」可自行指定名称。
- [审阅改动](http://127.0.0.1:5190/chat?demo=review) 对比助手头像的代码。选择应用或保留原文件，再展开并复制对应版本。只改动当前轮次的示例字符串。
- [查看日历](http://127.0.0.1:5190/chat?demo=permission) 请求查看周五下午的示例日历。先拒绝，再点「重新回复」和「仅允许这一次」。只有本次同意后才会读取内置数据。
- [写封短笺](http://127.0.0.1:5190/chat?demo=stream) 逐段接收短笺。用输入框右侧的停止按钮中断，已收到的正文可以复制。暂停动效时仍可接收文本。

以上场景共用[本地任务控制器](src/routes/chat/runner.ts)。每轮回复单独持有请求和计时器，切换会话保留进度。实际接入时由宿主完成鉴权、执行、取消及接收数据。

### [个人助理任务](http://127.0.0.1:5190/chat?demo=meeting)

1. 点击「安排会议」。任务先并行查找 Alex 和共同空档，再整理议程。点击计划上的暂停按钮暂停任务，继续后从剩余时间开始。页面右上角的暂停按钮只影响动效。
2. 选下周二，再点「修改时间」改选下周三。核对收件人、时区、时间和议程。拒绝会结束这次任务，点击「重新回复」会重新开始。
3. 点击「确认发送」后等待回执。要体验结果未知，直接打开[延迟回执示例](http://127.0.0.1:5190/examples?demo=meeting&delivery=delayed)。确认后点击「核对结果」，宿主按原操作编号查询。
4. 核对成功后，助手逐段输出摘要。可切换会话再回来查看。演示仅使用内存数据，不访问真实联系人、邮件或日历。

从[执行进度组件](http://127.0.0.1:5190/docs?group=tasks)进入独立示例，或在[任务生命周期](http://127.0.0.1:5190/docs/lifecycle)逐条回放事件。接入时可对照[公开类型与状态转换](src/lib/task.ts)、[本地演示宿主](src/routes/chat/meeting.ts)和[任务视图](src/routes/chat/TaskView.svelte)。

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
| [ChatComposer](src/lib/ChatComposer.svelte) | 绑定 `value` 与 `reasoning`，按需用 `bind:files` 绑定初始为 `[]` 的 `File[]`。`onSend(text, reasoning, files)` 提供本轮快照，由应用处理传输和清空。传入可选的 `uploads` 即启用逐项进度和发送前检查。自定义加号菜单可调用实例的 `chooseFiles()`。自定义预览仍用 `attachment`，移除后传 `undefined`。 |
| [ThinkingLevel](src/lib/ThinkingLevel.svelte) | 用 `bind:value` 选择下一轮的思考程度。 |
| [Dictation](src/lib/Dictation.svelte) | 宿主提供识别结果，经确认后用 `onConfirm` 将文本交给草稿。 |
| [VoiceMode](src/lib/VoiceMode.svelte) | 宿主控制聆听、思考、回复、中断和结束。 |
| [AgentActivity](src/lib/AgentActivity.svelte) | 接收 `phase`、`label` 和可选的 `progress`。默认插槽渲染正文，`actions` 放宿主操作。 |
| [TaskPlan](src/lib/TaskPlan.svelte) | 传入标题、步骤、进度、状态和可选的工具明细。支持 `bind:open`、`onPause` 和 `onResume`。 |
| [ToolCall](src/lib/ToolCall.svelte) | 传入 `name`、`status` 和可公开的摘要。支持 `bind:open`、成功结果插槽和失败时的 `onRetry`。 |
| [ChoiceRequest](src/lib/ChoiceRequest.svelte) | `onChoose` 返回请求和选项标识。宿主核对本次请求是否有效。 |
| [PermissionRequest](src/lib/PermissionRequest.svelte) | 传入 `title`、`scope`、`status` 和 `onDecision`。宿主校验 `allow` 或 `deny` 后更新状态。 |
| [ActionRequest](src/lib/ActionRequest.svelte) | `state` 表示待确认、已提交或已收到回执。通过 `onEdit`、`onDecision` 和 `onCheck` 传回原动作标识。 |
| [InteractiveRenderer](src/lib/interactive/renderer/InteractiveRenderer.svelte) | 传入本轮 `runtime`，用 `textOptions` 调整正文，用 `onInput` 接收有效选择，`renderItem` 可替换特定展示项。参见 [Interactive UI SDK](INTERACTIVE.md)。 |
| [InteractiveLoading](src/lib/interactive/renderer/InteractiveLoading.svelte) | 默认包裹交互区域，用 `status` 切换流光与完成反馈。局部导入可用 `variant="inline"`。支持 `heading`、`label`、`actions`、`children`、`speed` 与 `paused`。在[回复内容](http://127.0.0.1:5190/agent-messages?component=interactive-loading)调整外观与播放速度。 |
| [StreamingMessage](src/lib/StreamingMessage.svelte) | 用 `text` 传入已接收的全部纯文本。`status` 控制回复状态，`speed` 调整新文字的入场速度，`effect` 支持 typewriter、fade、scale、rise、wave。 |
| [SourceList](src/lib/SourceList.svelte) | `compact` 以行内链接显示引用，`limit` 限制初始条数。 |
| [CodeResult](src/lib/CodeResult.svelte) | 用 `diff` 区分添加和删除的行，`bind:wrap` 切换自动换行。复制保留原文。 |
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
| [XingLingAvatar](src/lib/XingLingAvatar.svelte) | 复用四瓣玻璃头像 `xingLingBot`，用 `tone` 和 `motif` 修改色调与配饰。 |
| [XingLingPicker](src/lib/XingLingPicker.svelte) | 双向绑定 `tone` 和 `motif`，组合 25 种个人形象。`detailed` 开启状态、尺寸和速度调节。 |
| [BotAvatar](src/lib/BotAvatar.svelte) | `type` 可取 [botAvatarTypes](src/lib/engines/bot-avatars/presets.ts) 中的 18 种形体。`state` 为 `default`、`working`、`sleeping`。原版五种材质之外，AUI 提供 `glass` 材质和 `xingLingBot` 预设。 |
| [BotAvatarDemo](src/lib/showcase/BotAvatarDemo.svelte) | 用 `variant` 选择 `team`、`roster` 或 `chat`，按需传入 `seeds` 固定眨眼和动作的时机。 |
| [MetalFxDemo](src/lib/showcase/MetalFxDemo.svelte) | `variant` 选 `circle`、`text`、`composer` 或 `badge`。输入型场景支持 `bind:value`、`onSend`。用 `reflection`、`glow`、`bend` 调整反光、辉光和形变。 |
| [MetalFx](src/lib/MetalFx.svelte)、[MetalText](src/lib/MetalText.svelte)、[MetalBadge](src/lib/MetalBadge.svelte) | 按钮、圆形、文字或徽章。`preset` 为 `chromatic`、`silver`、`gold`。`bend` 开启按钮悬停形变。 |
| [ImageGeneration](src/lib/ImageGeneration.svelte) | `images` 为图片地址或地址数组。`autoReveal` 循环播放，`revealed` 可受控切换。`onCycle`、`onImageError` 提供状态和失败原因。通过 `bind:this` 可调用 `triggerReveal()`、`triggerHide()`、`triggerRegenerate()`。 |
| [MagneticUI](src/lib/MagneticUI.svelte) | `x`、`y` 为 0 到 1，另可传磁极、角度与强度。 |
| [VoicePosition](src/lib/VoicePosition.svelte) | `angle` 为角度，`distance` 的单位为米，`level` 为音量。 |
| [MoodRecognition](src/lib/MoodRecognition.svelte) | 传入 `mood`、`score` 和归一化坐标 `x`、`y`。 |

## 附件预览

打开[组件预设](http://127.0.0.1:5190/agent-input?component=chat-composer&preset=preview)或 [Chat 图文示例](http://127.0.0.1:5190/chat?demo=preview)。用 `bind:files` 绑定本地附件即可。预览在本机读取当前文件，独立于上传控制器。每条消息和当前草稿分别按文件顺序浏览，不跨消息收集图片。

| 内容 | 操作与边界 |
| --- | --- |
| 图片 | 方向键、左右箭头或横滑切图。滚轮、双指、加减键或工具栏缩放至 1–6 倍。双击切换两倍与适应窗口，放大后拖动。点百分比或按 0 复位。 |
| Markdown、文本、代码、JSON | UTF-8 文本最多读取 256 KiB。区分标题、列表、代码块和正文，Markdown 最多 1,000 行。JSON 可格式化时缩进显示，其他情况保留源文本。HTML 和脚本作为文本展示。 |
| CSV、TSV | 按分隔符和引号拆分单元格，首行作表头。沿用文本读取上限，最多展示 200 行和 24 列。截断时提示下载原件。 |
| 音频、视频、PDF | 音频保留卡片播放器。视频使用浏览器原生控件。PDF 检查文件头和阅读器支持后嵌入。解码与阅读能力取决于浏览器。 |
| 其他格式或读取失败 | 显示文件信息并提供原文件下载。Office 文件和压缩包不做在线转换。 |

关闭预览回到触发卡片，不提交表单。切换图片清除缩放、位移和上一张的临时地址，关闭或销毁时释放预览资源。

## 上传接入

[可运行用法](src/routes/docs/examples/ChatComposer.svelte)与[组件预设](http://127.0.0.1:5190/agent-input?component=chat-composer&preset=upload)演示了上传与失败恢复。省略 `uploads` 时沿用仅绑定文件的行为。

1. 在 Svelte 组件初始化时调用 `createAttachmentUploads(() => files, upload)`，将结果传给 `ChatComposer`。文件按对象身份区分。Chat 在页面级读取所有会话的草稿文件，不包含历史消息。
2. 实现 `AttachmentUploader`。每次尝试接收文件和 `{ signal, report, attempt }`。将取消信号接入实际请求，按已传字节占比调用 `report`。服务端确认后完成 Promise，失败时拒绝。上传凭据、返回的文件标识和服务器清理由业务应用管理。
3. 用 `uploads.get(file)` 读取 `uploading`、`complete`、`failed` 或 `cancelled`，控制器尚未登记时返回 `undefined`。用 `cancel(file)` 中断当前尝试，`retry(file)` 只重新发起失败或已取消项。移除与销毁会中止活动请求，旧尝试的进度与结果将被忽略。
4. `onSend` 仍接收原文、思考程度和文件快照。宿主决定提交时机并清空草稿。示例仅在浏览器里计时，不会向网络传输文件。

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

安装仓库根目录与 `aui` 的依赖后执行。浏览器验收会构建预览站和组件包，在独立 Svelte 页面验证 SSR、水合与交互，再逐页检查动态效果、媒体处理和小屏用法。[独立使用方](tests/package.html)也会以 Vite 的生产配置构建，无需安装站点主题。测试同时核验亮色和暗色模式下发送、审批与代码差异的可读性。

```sh
pnpm --dir aui check
pnpm --dir aui build
pnpm exec playwright install chromium
node --test tests/web/aui.test.mjs
uv run --frozen star-verify run aui
```

与上游固定版本逐帧比较、生成离线对照页和录制并排视频的方法见[对照记录](UPSTREAM.md)。验收依据见 [AD-AUI](../specs/domains/aui/AD.md) 和[测试设计](../specs/domains/aui/TD.toml)。
