# AUI Interactive UI SDK · aui/1 到 aui/4

一轮回答可以先显示结论，再给读者一个滑块，接着画出由这个滑块控制的曲线。读者在曲线到达前改了数值，曲线第一次出现就采用新值。只读端可以直接展示同一轮的文字投影。

[Web 快速接入](http://127.0.0.1:5190/docs/interactive) · [各模块示例](http://127.0.0.1:5190/docs/interactive#modules) · [渲染器属性与用法](http://127.0.0.1:5190/docs/interactive-renderer)

| 入口 | 职责 |
| --- | --- |
| `aui/interactive` | 聚合无框架的 API。用 `createInteractiveStream` 在本地串起编译和接收 |
| `aui/interactive/protocol` | 版本常量、帧类型、JSON Schema 和各修订的工具契约 |
| `aui/interactive/prompt` | 用 `createInteractivePrompt` 生成编写规范。用 `createChatInstructions` 合并宿主说明 |
| `aui/interactive/compiler` | `StreamingCompiler` 将助手正文的新增片段编成有序帧 |
| `aui/interactive/runtime` | `InteractiveRuntime` 校验来帧，处理本轮输入、中止和本地投影 |
| `aui/interactive/state` | `createStateAdapter` 选择视图关心的值。只读使用方持有 `InteractiveState` |
| `aui/interactive/adapters/swp` | 提供方用 `createInteractiveTool`、`createChatTool` 或 `streamFrames`，接收方用 `receiveOutcome` |
| `aui/interactive/renderer` | Svelte 5 默认导出 `InteractiveRenderer`。可用 `renderItem` 替换特定内容，其余沿用默认渲染 |

组件包根 `aui` 也具名导出 `InteractiveRenderer` 和 `InteractiveRendererProps`。无界面服务可直接导入上表中除渲染器外的任意模块。浏览器示例见 `/docs/interactive-renderer` 和 `/chat?demo=visual`。

Chat 中的[旋转棱柱](http://127.0.0.1:5190/chat?demo=prism)在 `aui/3` 的 `@end` 到达后可操作，正文随后继续生成。[分段几何](http://127.0.0.1:5190/chat?demo=geometry)使用 `aui/4`，两次 `@show` 依次交付长方体和内切椭球，期间通过 `@say` 追加解释，`@end` 提交体积读数。两个示例都使用本地分片，实际运行编译器、运行时和隔离绘图环境，不请求模型。

**升级须同步改动使用方。** 已移除 `aui/answer`、`aui/answer/view` 和包根的旧 SDK 导出。编译器、运行时、渲染器以及工具函数请直接按表更新。开发宿主与 Chat 一起升级到 `/__aui/interactive`，主题色变量使用 `--aui-interactive-accent` 和 `--aui-interactive-surface`。SWP 工具仍名为 `assistant.answer`，线上帧沿用 `answerId` 和原有四个版本。更新后刷新页面，未保存的内存选择不会跨刷新恢复。

## 选择回答内容和展示方式

在真实问答中，应用先约定本轮版本和资源，用 `createInteractivePrompt(resources, version)` 提供编写规范。模型根据问题选择正文、预制声明或交互程序，版本允许时可以混合使用。文档中的本地演示使用固定输入。

| 目的 | 入口 | 什么时候可见 |
| --- | --- | --- |
| [组合预制组件](http://127.0.0.1:5190/docs/interactive/protocol#declarations) | `@ui` | 每条完整声明通过校验后显示。滑块、读数、曲线、图片、候选时段和详情从第一版开始提供，第二版加入条形图。 |
| [让模型编写交互图](http://127.0.0.1:5190/docs/interactive/prompt) | `@app` | 第三版在 `@end` 后运行，第四版还可以在 `@show` 处逐段交付。 |
| [按需加载自定义模块](http://127.0.0.1:5190/docs/interactive/custom) | `renderItem(item, fallback)` | 应用为已校验的类型选择本地模块。例如仅为 `plot` 使用采样图，其他项及加载失败的项调用 `fallback()`。 |

自定义模块属于应用的 Svelte 渲染层。应用固定 `import()` 的路径，按需加载后把当前展示项交给组件。输入和文字投影仍由本轮运行时维护。不要根据模型内容导入文件。隔离程序没有模块加载能力。

### 等待首帧和后续段

收到 `@app` 标题后，`InteractiveRenderer` 在原位预留首帧。图形、控件和读数逐段出现，流光沿整个区域移动，已绘制的内容可以立即操作。等待提示不计入首段正文。用 `--aui-interactive-accent` 设置强调色，`--aui-interactive-surface` 设置背景，`--aui-interactive-stage-width` 限制图形和占位的最大宽度。

只有程序正常闭合且最后一段画面已绘制，区域才显示“已完成”并向外扩散一圈柔光。后续讲解可继续到达。复位、回到历史或恢复播放时都不会再次扩散。停止或失败时保留相应提示。若 `@show` 后的程序被截断，快照中已交付的 `ProgramItem` 会标记 `incomplete: true`，即使有 `@say` 讲解穿插也能识别。该标记只用于本地快照。

从包根导入 [InteractiveLoading](http://127.0.0.1:5190/docs/interactive-loading) 和 `InteractiveLoadingProps`，可以为自己的交互内容使用同样的边界。默认的 `region` 模式以 `children` 决定高度，右侧操作通过 `actions` 插入。保持组件挂载，在内容真正可用时将 `status` 从 `loading` 改为 `complete`。取消或失败时传入 `stopped` 或 `error`。

```svelte
<script lang="ts">
  import { InteractiveLoading, type InteractiveLoadingProps } from 'aui';
  import type { Snippet } from 'svelte';

  let { status, children }: { status: InteractiveLoadingProps['status']; children: Snippet } = $props();
</script>

<InteractiveLoading heading="本周阅读计划" {status}>
  {@render children()}
</InteractiveLoading>
```

局部导入可用 `<InteractiveLoading variant="inline" label="正在加载图表" />`，就绪或失败后撤下。两种模式都支持 `speed` 和 `paused`。暂停及系统减少动态时仍显示文字和静态边界。

## 最小接入

```svelte
<script lang="ts">
  import { createInteractiveStream } from 'aui/interactive';
  import InteractiveRenderer from 'aui/interactive/renderer';

  const answer = createInteractiveStream('message-1');
  answer.push('每小时有 60 分钟。\n');
  answer.push('@ui {"type":"slider","id":"h","label":"时长","min":1,"max":8,"step":1,"initial":2,"unit":"小时"}\n');
  answer.push('@ui {"type":"metric","label":"换算结果","value":["*","$h",60],"unit":"分钟"}');
  answer.finish();

  function copy() {
    return navigator.clipboard.writeText(answer.runtime.snapshot.text);
  }
</script>

<InteractiveRenderer runtime={answer.runtime} />
<button onclick={copy}>复制当前结果</button>
```

接模型时，宿主为本轮生成唯一 ID 和数据目录，把 `createInteractivePrompt(resources)` 加到该轮的 Agent 指令。该函数只列举有效的资源键。模型还需要的名称含义、事实、时间和单位由宿主按权限提供。只向编译器传入**本轮助手正文的增量**。普通用户消息、工具输出、历史文本和部分函数调用保持各自原有契约。不要把包含旧前缀的整个字符串重复推入。

```ts
import { createInteractiveStream, createInteractivePrompt, type UIResources } from 'aui/interactive';

const resources: UIResources = {
  images: { dunes: '/dunes.svg' },
  intervals: {
    free: [
      { id: 'tue', label: '周二', start: 840, end: 900, detail: '周二 14:00 一起评审？' },
      { id: 'wed', label: '周三', start: 600, end: 660, detail: '周三 10:00 一起评审？' }
    ]
  }
};
const instructions = createInteractivePrompt(resources);
const { runtime, push, finish } = createInteractiveStream('turn-17', resources);
const unsubscribe = runtime.subscribe(({ text }) => console.log(text.length));
// 从宿主的模型适配器取得 AsyncIterable<string>，每个分片调用 push(delta)。
push('当前正在生成');
finish(); // 用户取消传 'stopped'，传输失败传 'error'。
unsubscribe();
```

`push` 返回本次是否交付了可见更新。控制行尚未完成时返回 false 属于正常情况。每轮只结束一次。重新生成要更换 ID 和实例。切换会话时保留原来的 runtime，返回时使用同一实例。卸载由宿主停止上游数据源。客户端断线可调用 `runtime.interrupt('error')`，拒绝后续帧并保留已收到的内容。

## 让其他组件订阅同一轮状态

宿主持有运行时，交互视图把用户输入交给 `runtime.input`。只需展示进度、复制文字或绘制概要的组件可以只取 `runtime.state`。以下示例把两端分开，读数会随输入变化，即使网络帧号没变。

```ts
import { StreamingCompiler } from 'aui/interactive/compiler';
import { InteractiveRuntime } from 'aui/interactive/runtime';
import { createStateAdapter } from 'aui/interactive/state';

const compiler = new StreamingCompiler('duration');
const runtime = new InteractiveRuntime('duration');
const reading = createStateAdapter(runtime.state, ({ items }) =>
  items.find((item) => item.type === 'metric')?.display
);
const stop = reading.subscribe((value) => console.log(value ?? '等待读数'));
const first = compiler.push(
  '@ui {"type":"slider","id":"h","label":"时长","min":1,"max":8,"step":1,"initial":2}\n'
);
if (first) runtime.receive(first);
runtime.input('h', 3);
const end = compiler.finish('complete', '@ui {"type":"metric","label":"分钟","value":["*","$h",60]}');
if (end) runtime.receive(end); // 180
runtime.input('h', 5); // 300
stop();
```

`subscribe` 会立即提供当前值，之后按 `Object.is` 判断是否变化。若选择器构造新对象，可传第三个参数比较两个值。等值时保留上一次的引用。Svelte 可以直接订阅，其他宿主可通过 `getSnapshot()` 主动读取。退订只停止该订阅的通知。

## 模型编写格式

普通段落按纯文本原样显示。只有行首的 ASCII `@ui `（含一个空格）保留给声明，后接单个 JSON 对象。一个换行结束一条声明，支持 LF 和 CRLF。正常结束可以省略最后的换行。展示声明语法时，用至少三个反引号或波浪号包围代码，围栏行可缩进至多三个空格，关闭围栏用相同符号且长度不短于开始围栏。围栏及其内容按字面量显示。无效声明替换为局部提示，后文继续。被中止的未闭合声明不会创建控件。

```text
调高频率，看看同一秒里能数出几个波峰。
@ui {"type":"slider","id":"f","label":"频率","min":1,"max":5,"step":1,"initial":2,"unit":"Hz"}
@ui {"type":"plot","label":"振幅 · 秒","domain":[0,1],"range":[-1,1],"value":["sin",["*",6.283185307179586,["*","$x","$f"]]]}
@ui {"type":"metric","label":"单个周期","value":["/",1,"$f"],"unit":"秒"}
```

```text
两段共同空档中，周二更早。
@ui {"type":"intervals","id":"slot","label":"下周 · 北京时间","dataRef":"free"}
@ui {"type":"detail","selection":"slot","label":"邀请草稿"}
```

| type | 必填字段 | 可选及语义 |
| --- | --- | --- |
| slider | id、label、min、max、step、initial | unit。范围递增，正步长，初值与上限都在从下限开始的步长网格内，最多 10,000 步，最多六位小数 |
| metric | label、value | unit。value 是数值表达式 |
| plot | label、domain、range、value | 两个区间分别是横纵轴的两个递增端点。等距取含端点的 193 个样本，越界和不可计算点断开 |
| image | dataRef、alt | 如 `@ui {"type":"image","dataRef":"dunes","alt":"夕阳下的沙丘"}`。缺图保留说明 |
| intervals | label、dataRef | 省略 id 时只读，提供 id 时可单选，初始选择宿主提供的第一项 |
| detail | label、selection | selection 指向先前可单选的 intervals 的 id。正文来自当前时段的 detail |

- 每个控件 id 在一轮中唯一，保留 `x`。控件、选项、资源键以英文字母开头，限 48 个字母、数字、下划线或短横线，排除 Object 原型上的属性名。label、unit、alt 分别最多 120、24、300 个 UTF-16 单元，必须有非空白可见文本。拒绝额外字段。
- 数值表达式支持绝对值不大于 10⁹ 的有限常量、先前滑块引用 `"$id"`、仅限曲线内的横坐标 `"$x"`。一元数组支持 sin、cos、abs，三角函数使用弧度。二元数组支持 +、-、*、/、min、max。树深最多 8 条边、总计最多 64 个节点。无效引用、非有限结果和除零不产生可执行行为。轴跨度至少 0.000001，数值输入及轴端点同样限制在 ±10⁹ 内。
- 每轮最多 32,768 个 UTF-16 单元、64 条指令、8 张曲线图。单条 JSON 最多 2,048 个单元。超出总量时保留已接受的前缀并显示省略提示。
- 宿主为每轮绑定的 `images` 和 `intervals` 各最多 64 组。图片位置仅接受站内根路径或不带身份信息的 HTTPS 地址。宿主负责资源授权、来源与内容安全策略，显示图片会按该绑定加载。时段组有 1 至 12 个唯一 ID 的选项，start 和 end 是当地零点起的整分钟，0 ≤ start < end ≤ 1440。宿主按统一时区、显示顺序准备 label、时刻和最多 1,024 个单元的 detail。不可用的绑定只显示替代内容。模型不能声明地址、选项、脚本、业务动作或授权状态。

## 跨端帧

`StreamingCompiler(answerId)` 按顺序对新增文本调用 `push`，有更新时返回一帧，未形成更新返回 null。最后调用 `finish()` 交付终帧。每帧是一次追加，终帧也可能包含新内容，接收端须按顺序处理全部帧。

```json
{"version":"aui/1","answerId":"turn-17","revision":1,"status":"streaming","blocks":[{"type":"text","text":"每小时有 60 分钟。\n"},{"type":"slider","id":"h","label":"时长","min":1,"max":8,"step":1,"initial":2}]}
```

```json
{"version":"aui/1","answerId":"turn-17","revision":2,"status":"complete","blocks":[{"type":"metric","label":"分钟","value":["*","$h",60]}]}
```

1. `answerId` 由宿主分配，以 ASCII 字母或数字开头，余下可包含字母、数字、下划线、点、冒号或短横线，共 1 至 128 字符。重试用新 ID。
2. `revision` 从 1 连续递增。`blocks` 包含上述声明，以及编译器专用的 `text`（非空 text）和 `notice`（reason 为 invalid、incomplete 或 limit）。连续文本合成一个显示块，已有显示项次序不变。流中帧至少有一块，终帧可空。状态从 streaming 进入 complete、stopped 或 error。只有 streaming 和 complete 可交互。
3. `new InteractiveRuntime(answerId, resources)` 的 `receive(unknown)` 检查版本、身份、修订、块结构、引用和累计预算，整帧接受或返回 false。遇到缺帧由宿主处理重传或中断。合法的帧不能代替数据授权。没有图形环境时读取 `snapshot.text`。另一图形端可消费 `snapshot.items` 或按此规范实现同一计算。
4. `runtime.input(id, value)` 只接受当前值以外的合法本地输入，返回 `{answerId,revision,id,value}` 或 null。输入不修改网络修订。重放只恢复模型输出，新的实例从默认值开始。接收方可单独保存本地选择，须按身份和会话隔离，恢复时重新校验。
5. `InteractiveRenderer` 的 `onInput` 仅在默认控件收到有效操作时触发。`renderItem(item, fallback)` 允许宿主按类型替换组件，其余调用默认片段。`textOptions` 把当前版本 `StreamingMessage` 的展示属性传给各段正文。宿主识别意图后如需更改业务状态，另走原有请求、确认、授权、执行和回执流程。不要从普通正文或预览文本推断业务成功。

## SWP 0.1 绑定

以独立的新工具修订声明能力。SWP 保持连接身份、请求、结果序列和业务可达性的现有语义。`aui/1` 只约定此工具的增量与成功结果中的 `data`，不改变其他工具或文本历史。模型正文在能力提供方完成编译。

```ts
import { InteractiveRuntime } from 'aui/interactive/runtime';
import { createInteractiveTool, receiveOutcome } from 'aui/interactive/adapters/swp';
import type { ToolBinding, Connection } from '@star/swp';

export function answerTool(
  generate: (question: string, instructions: string, signal: AbortSignal) => AsyncIterable<string>
): ToolBinding {
  return createInteractiveTool(({ question, instructions, signal }) =>
    generate(question, instructions, signal)
  );
}

export async function ask(reader: Connection, runtime: InteractiveRuntime, question: string) {
  function accept(outcome: Parameters<typeof receiveOutcome>[1]) {
    if (!receiveOutcome(runtime, outcome)) runtime.interrupt('error');
  }
  try {
    const result = await reader.call('writer', 'assistant.answer', '1', 'display', { question }, {
      actionId: runtime.snapshot.answerId, onUpdate: accept
    });
    accept(result);
    return result.status;
  } catch (error) {
    runtime.interrupt('error');
    throw error;
  }
}
```

将返回值放进提供方的 `tools`。工具会把问题与 Agent 指令分开交给生成函数。若需资源，可给 `createInteractiveTool` 传第二个参数，即按 `{sender, answerId, question, signal}` 查找本轮已授权数据的函数。客户端也要按本轮授权绑定相同资源名。

调用方在发起动作前创建 runtime 并挂载视图，让进度到达时就能交互。`baseFrameSchema` 是可序列化的 JSON Schema Draft 2020-12。自定义工具可直接使用 `baseContract` 的 delta 模式和分状态 Schema。接收端复制并保留校验后的值，允许宿主把 Svelte 响应式状态中保存的帧直接传给 `receive`。

`streamFrames` 使用本次 action ID，优先发首段、开头的短句及已完成的行。随后逐渐加大每批正文的长度，为可选的 accepted 留一个位置，最多发 30 条 running，余量合入 completed。SWP 的 sequence 与回答修订分别核对。使用适配器的工具不要自行追加其他 running。取消和执行失败沿用 SWP 的非成功结果，客户端分别冻结为 stopped 和 error，业务原因由宿主保留。断线也可能意味着结果未知。

## 可选的 Chat 修订 2

既有入口默认保持第一版。支持新修订的双方显式选择 `chatVersion`（`aui/2`）。在同一动作内协商一次，混合版本按无效帧处理。两版共用正文、图片、时段、受限计算和交互语义。第二版增加离散数值比较和上下文参数。

```ts
import { InteractiveRuntime, chatVersion, createChatTool, receiveOutcome } from 'aui/interactive';

const tool = createChatTool(
  ({ instructions, history, question, signal }) =>
    model.stream({ system: instructions, history, question, signal }),
  () => ({ resources, instructions: '按需使用已提供的图片与示例时段。' })
);
// 提供方注册 tool。调用方为每次请求创建一个独立 runtime。
const runtime = new InteractiveRuntime(actionId, resources, chatVersion);
const params = { question, assistant: 'standard', history: [] };
const result = await reader.call('agent', 'assistant.answer', '2', 'display', params, {
  actionId,
  onUpdate(update) {
    if (!receiveOutcome(runtime, update)) runtime.interrupt('error');
  }
});
if (!receiveOutcome(runtime, result)) runtime.interrupt('error');
```

`createInteractivePrompt(resources, chatVersion)` 生成编写规范。宿主说明资源语义，用户文字和历史不能充当宿主指令。`assistant` 为宿主认可的短标识，`question` 最长 8192。可带最近 0–4 对 `{user, assistant}` 文字，每段最长 2048。以上长度按 UTF-16 计。宿主应根据用户可见范围生成快照，禁止把历史当作授权。自定义 SWP 工具可复用 `chatContract`。

`createChatInstructions({ resources, instructions })` 与 `createChatTool` 共用同一套指令拼装。宿主可以用固定的公开说明准备一个空线程。每次动作仍须检查实际指令与准备值一致，并且只使用一次。不要把历史、问题、个人数据或动态授权放进待命线程。

用 `hasUIContent(frame.blocks)` 或 `hasUIContent(runtime.snapshot.items)` 判断是否到达首个可展示的正文或组件。函数接收已经校验的块或投影。单独的空白和提示不计入。第二版会合并前导空白，首段无需等待标点或下一批次。

需要追问时，在用户发送的那一刻调用 `createChatHistory([{ user: previousQuestion, answer: runtime.snapshot }])`，可按时间顺序传入同一会话中可见的多轮快照。返回最近四对已完成的非空问答，短回答沿用原文字投影。长回答优先保留能完整放下的滑块读数、已选时段和计算值，再截取其余文字，以省略号标记节选。此过程不改变控件状态和复制结果。

```text
@ui {"type":"bars","label":"库存变化","unit":"箱","items":[{"label":"入库","value":20},{"label":"出库","value":-10}]}
```

条形图用 2–12 个同单位的数，数值范围 ±10⁹。每项仅有 `label`（最长 48）和 `value`（有限数）。条形图和函数图合计最多 8 个。各值以同一零线为基准。无网络的直接消费可使用 `createInteractiveStream(id, resources, chatVersion)`。有动画的界面在收帧之前挂载 `InteractiveRenderer`，历史挂载不重播。暂停不改变数据接收。

第二版的计算值遇到较长的小数会用 `≈` 标注近似值。界面和复制文字一致，实际计算和滑块步长保持原精度。

实际 Chat 宿主在回环地址运行。考虑推理时间可能超过 TypeScript 调用端的固定等待时间，它用 Python 接收回执，再转给浏览器。生产调用方还需要处理异常、未知结果和中断。具体运行方法见工作区的 `aui/LIVE.md`。

## 可选的交互程序修订 3

默认帧版本仍为 `aui/1`。允许程序的 Chat 同时在两端选择 `programVersion`（`aui/3`），沿用同一 SWP 工具和 `display` 用途，设置 revision 为 `3`。SDK 导出 `programContract`、`programFrameSchema` 和 `UIProgram`。模型自行决定用正文、上述全部标准组件、交互程序或混排。没有按问题关键词分派的步骤。

```ts
import {
  InteractiveRuntime, createChatTool, createChatInstructions, programVersion
} from 'aui/interactive';

const version = programVersion;
const instructions = createChatInstructions({ resources }, version);
const tool = createChatTool(
  ({ instructions, history, question, signal }) =>
    model.stream({ system: instructions, history, question, signal }),
  () => ({ resources }),
  version
);
const runtime = new InteractiveRuntime(actionId, resources, version);
// 沿用修订 2 的 params、receiveOutcome 和 InteractiveRenderer，双方显式选 revision '3'。
```

无 SWP 的本地输入可用 `createInteractiveStream(id, resources, programVersion)`。仅编译最终回答渠道，普通文本与旧版本不会被升级为程序。每轮限一个完整的程序。标题最多 120 个 UTF-16 单元，程序体最多 16,384 个单元，计入整轮 32,768 上限。不要在声明或程序外套代码围栏。

```text
拖动端点，试试改变这段线的长度。
@app 线段实验
s.x ??= 310;
if (e.type === 'drag') s.x = Math.max(60, Math.min(420, s.x + e.dx));
if (button('short', '缩短')) s.x = Math.max(60, s.x - 20);
line(40, 150, s.x, 150, 'accent', 4);
circle(s.x, 150, 10, 'blue');
metric('长度', Math.round(s.x - 40));
@end
```

行首 `@app ` 和标题产生一个 `{type:'building',label}` 进度块。程序体在服务端缓冲，独占一行的 `@end` 闭合后才发送 `{type:'app',label,source}`。这两个块可在同一帧。接收端要求先后配对，标题一致，期间仅允许后继程序或诊断。最终投影替换进度块。未闭合、超限和中断保留已有内容。旧版本、代码围栏和普通 JSON 声明都不能创建可执行块。程序源码属于帧数据，按本轮的可见范围保护，不要把帧或源码写入日志。

### 交互程序接口

程序体是同步 JavaScript。每个事件在新上下文从头计算，持久化的只有本图 JSON 对象 `s`。先处理事件，再按绘制顺序输出完整界面。输入变量 `e` 在首次运行时为 `{type:'init'}`。本地操作不产生 SWP 修订、推理请求或业务意图。

| API | 语义 |
| --- | --- |
| `e.type` 为 `down`、`drag`、`up`、`tap` | 画布坐标 x、y 和拖动增量 dx、dy。先抬起再判断是否为未拖动的点按。方向键模拟移动，Shift 加大步长，Enter 或空格点选 |
| `button(id, label, selected?)` | 在画布外显示原生按钮。本次点按返回 true，事件带 type=button 和 id |
| `slider(id, label, min, max, step, value)` | 返回最新值，存回 s。事件带 type=slider、id 和 value。同一帧内按钮和滑块共用唯一 ID |
| `metric(label, value)` | 显示简短读数。标准控件与程序内控件分别管理状态 |
| `animate()` | 申请下一次 tick，dt 以秒计。只有可见且允许动效时推进。手动操作不依赖 tick |
| `line(x1,y1,x2,y2,color,width)`、`arrow(...)`、`poly(points,stroke,width,fill)` | 线段、箭头和由坐标对组成的折线。填充折线时闭合 |
| `circle(x,y,r,fill,stroke,width)`、`ellipse(x,y,rx,ry,fill,stroke,width)`、`rect(x,y,w,h,fill,stroke,width,radius)` | 前两种定位中心，矩形定位左上角 |
| `text(x,y,value,color,size,align)` | 纵向居中，横向 left、center 或 right。内容仅作文字显示 |
| `unit(v)`、`orbit(cx,cy,scale,yaw,pitch)` | 向量归一化、通用正交相机。每帧调用一次 orbit 得到投影函数。相机把拖动累计到 s._view，投影函数接收三维点，返回画面坐标和朝向观察者的深度 |

逻辑宽高 W=480、H=300，画布按比例缩放。画笔只接受预定义色名 ink、muted、grid、surface、accent、blue、orange、purple、red、none 或十六进制颜色。禁止输出标记、网址或样式。可通过 `createInteractivePrompt(resources, programVersion)` 获取与模型一致的具体参数和示例。

### 隔离与失败

- `aui/interactive` 在无 DOM 环境只编译和投影。Svelte 默认视图在浏览器按需加载专用模块 Worker，需支持 `new Worker(new URL(..., import.meta.url))` 的打包器、WebAssembly 和相应站点策略。运行时随包分发，无需 CDN。禁止用宿主 eval、内嵌网页或后端执行作兼容回退。
- Worker 在 QuickJS WASM 内解释程序，不提供宿主函数、模块加载、DOM、网络、存储或会话对象。每次调度限制 6 MiB 虚拟机堆和 192 KiB 栈，60 毫秒后请求中断。外层看门狗限制首次加载及执行 8 秒、后续调度 1 秒。空闲 15 秒释放 Worker，卸载或停止时关闭。以上资源限制用于本地预览，不能构成对任意不可信程序的完备安全证明。
- 状态限 16,384 个 UTF-16 单元，输出 JSON 限 192 Ki 单元。每帧最多 1,024 条命令、5,000 个折线顶点、32 个控件和 16 个读数。返回值通过白名单重建，宿主只创建固定 SVG 元素和原生控件。失败时显示局部提示，保留其他回答，支持重置。宿主不验证模型编写的领域算法是否正确。
- 复制和追问采用标题及可见读数，最多 1,024 个单元的程序摘要。无图形的使用方可只展示标题。自定义可信渲染器可调用 `runtime.updateProgramSummary(text)` 更新可见读数，不向模型发送源代码、内部状态或操作过程。

## 可选的渐进式场景修订 4

[ADR-AUI-0022](../specs/domains/aui/adrs/ADR-0022.md) 对应 `sceneVersion`、`sceneContract` 和 `sceneFrameSchema`。把上例的版本统一改成 `sceneVersion`，SWP 工具修订为 `4`。使用 `createChatInstructions(context, sceneVersion)` 获取完整规范。只想本地接入时用 `createInteractiveStream(id, resources, sceneVersion)`。旧修订继续按原约定交付。

```text
拖动图形，观察宽度变化。
@app 线段
s.x ??= 240;
if (e.type==='drag') s.x=Math.min(460,Math.max(40,s.x+e.dx));
line(20,150,s.x,150,'blue',3);
@show 左右拖动，改变终点位置
circle(s.x,150,7,'accent');
if(button('more','延长')) s.x=Math.min(460,s.x+20);
@show 也可以逐次延长
metric('长度',Math.round(s.x-20));
@end
```

- 第一段在 `@app` 标题后开始。在独占一行的 `@show` 前闭合所有语句，确保到这里为止程序能执行并产生可见结果。可附 120 个 UTF-16 单元以内的一句说明。每段只写新增代码，变量共享同一词法作用域。首段可直接操作，后续更新用同一组稳定的控件 ID。
- 新增的块为 `{type:'stage', label, index, source, caption?}`。标题必须匹配，编号从 1 连续增长，非空增量以换行结尾。最多七次 `@show`，加上 `@end` 提交的尾段。`app.source` 只包含最后的增量，有前段才允许空串收尾。没有 `@show` 时仍要等整个程序闭合。所有段共用一个程序预算。回执预算保留标题、各段和结尾，超出其余额度的正文合入后续帧。
- 第一段之后可在程序行间用 `@say ` 加一段原样文字和换行，由宿主串行写入并行生成的解释。它只产生普通 `text` 块，内容不会被当作 JS 或再次编译为指令。同一图下方的解释持续增长，后续段仍更新原图。未明确分隔的程序体不作为正文。
- 运行时在同一 `ProgramItem` 保留累计 `source`、分段结束位置 `steps` 和 `pending`。多个段共用一个回执也要按序验证。初始事件为 `init`，扩展用 `render`，只在真实输入时执行相应修改。用 `??=` 初始化状态，单个动作只处理一次。后段改变已有状态后在同一调度时限内以 `render` 重绘，保持之前的图层与新读数一致。普通手动交互不重播入场。减少动态、暂停或停止会取消入场。
- 一段失败则放弃该段和依赖它的后续段，保留最后有效的画面和状态，允许手动操作。单次操作失败只回滚这次输入，后续有效段仍可到达。自动更新出错后暂停，直至有新的有效输入或场景段。没有可用段时提示局部错误。停止或传输失败冻结最后一帧。跨轮只投影标题、可见讲解和读数。宿主可以监测 `data-scene-step`、`data-scene-target`、`data-scene-pending` 和 `data-scene-fault`，首个 `ready` 表示第一段已经可用。
- 通用正交投影 `const P=orbit()` 支持 `P.axes(length, labels)`、`P.vector(v, color, width)`、`P.ring(normal, radius, color, width, center)`、`P.box(size, center, color)`、`P.ellipsoid(radii, center, color)`。长方体尺寸和椭球半轴按三个方向给出，中心默认原点。它们在原来的虚拟机内生成路径，沿用同一输出校验和预算。

- `flow(labels, y, selected, color)` 在指定高度排布至多 12 个短标签及其连线，返回节点中心坐标。`meter(label, fraction, color)` 在画布外显示有数值的横条，比例限 0 至 1，与 `metric` 共享 16 项读数预算。
- `sequence(id, initial, operations, preset = [])` 从一组具名纯函数创建添加、删除末项和清空按钮，按当前顺序对初值依次应用函数。返回 `{steps, value}`。`id` 用字母开头，至多 39 位，允许英文字母、数字、下划线和短横线。至多 16 种变换和 8 个步骤，仍适用全图的控件总数限制。函数仅在虚拟机内有效，只有有序步骤名保存在本地状态中。

### 复验

在完整 Star Space 工作区安装锁定依赖，先执行 `pnpm --filter @star/swp build`。用 `uv run --frozen star-verify run P-0034` 验收独立导入、状态订阅和渲染器。用 `uv run --frozen star-verify run P-0021` 检查基础编译和 SWP。分离工作树的直接测试可以把 `STAR_SWP_WORKSPACE` 指向有已构建 SWP SDK 和 Python 环境的工作区，执行 `node --test tests/web/aui-interactive.test.mjs`。修订 4 另用 `uv run --frozen star-verify run P-0029`，覆盖分段、连续交互和并行解释。浏览器验收还需根项目的 Playwright 及 Chromium。实验依赖位于独立的 `experiments/openui`，不参与 SDK 的构建和运行。
