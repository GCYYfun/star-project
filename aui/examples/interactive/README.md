# AUI Interactive UI SDK

原有示例沿用 `aui/1`。另附 `agent-instructions-v2.txt` 与 `aui-2.schema.json`，供采用 Chat 修订 2 的宿主使用。采用修订 3 的宿主可用 `agent-instructions-v3.txt` 与 `aui-3.schema.json`，并按 `INTERACTIVE.md` 使用支持模块 Worker 的构建工具。采用修订 4 时使用 `agent-instructions-v4.txt` 和 `aui-4.schema.json`。真实模型服务在工作区单独启动，离线页面不会发起推理。

用浏览器打开 `interactive-demo.html`，无需联网或启动服务。选择「波形图解」并点「分步回放」，把频率调到 3 Hz，再逐帧接收下文。图和文字都应显示两秒内有 6 个周期。右侧可以改写声明、查看收到的帧、对照纯文本。窄屏时编辑区在回答下方。

选择「旋转棱柱」体验修订 3。拖动棱柱或聚焦图形后按方向键改变视角，把底面边数从 5 改为 6，棱数会从 15 变为 18。可以在「模型输出」中改写程序并重放。该示例用同一份 SDK 的 Worker，打包时将引擎嵌入离线页面，需要浏览器支持模块 Worker、Data URL 和 WebAssembly。波形、图片和时段示例按修订 1 解释输入。

## 安装与接入

在 Svelte 5 项目中将 `aui-0.0.1.tgz` 放入项目根目录，执行 `pnpm add ./aui-0.0.1.tgz`。组件要求 Svelte ^5.57.3。可从 `aui/interactive` 单独导入无框架的编译器、运行时和 SWP 工具，Svelte 视图从 `aui/interactive/renderer` 默认导入。按职责拆分导入的写法见 `INTERACTIVE.md`。

- `InteractiveLab.svelte` 是离线示例的完整 Svelte 组件。把它作为独立页面使用，可直接替换里面的本地样例。
- `INTERACTIVE.md` 说明编写格式、帧规范、控制权边界、组件与工具接入方法。
- `agent-instructions.txt` 来自 `createInteractivePrompt()`。需要本轮图片或选项时，请改用 `createInteractivePrompt(resources)` 生成指令，按当前权限绑定资源。
- `aui-1.schema.json` 是导出的 JSON Schema Draft 2020-12。客户端还须校验顺序、累计用量、引用关系和资源访问范围。
- `example.ndjson` 是一次实际 SDK 调用的输出，每行一帧，按文件顺序投递。重放只会恢复默认值。

在项目根目录使用 Node 运行下例，可以直接验证文字端。数字控件到达后立即调整为 5 小时，稍后收到的换算结果应为 300 分钟。

```js
import { readFileSync } from 'node:fs';
import { InteractiveRuntime } from 'aui/interactive/runtime';

const rows = readFileSync('example.ndjson', 'utf8').trimEnd().split('\n');
const runtime = new InteractiveRuntime('external-reader');
let changed;
for (const row of rows) {
  if (!runtime.receive(JSON.parse(row))) throw new Error('Invalid answer frame');
  changed ??= runtime.input('hours', 5);
}
console.log(runtime.snapshot.text);
```

本地回放按行分帧，`example.ndjson` 展示通过 `streamFrames` 合并模型分片的过程。同一份内容在两种模式下的分帧可以不同。预览数据来自本地固定样例。在线模型、数据授权和有业务后果的操作由接入方提供。

选择「分段几何」体验修订 4。第一段就能旋转长方体。把宽度调到 1.7，再按「接收下一帧」加入内切椭球和体积读数。视角和宽度会保留，两个体积显示为 2.04 和 1.07，比值约为 52.36%。可以在「协议帧」里检查每段只传新增内容。
