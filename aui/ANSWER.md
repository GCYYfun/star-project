# AUI 回答 SDK · aui/1 与 aui/2

一轮回答可以先显示结论，再给读者一个滑块，接着画出由这个滑块控制的曲线。读者在曲线到达前改了数值，曲线第一次出现就采用新值。只读端可以直接展示同一轮的文字投影。

| 入口 | 职责 |
| --- | --- |
| `aui/answer` | 生成 Agent 指令、编译、收帧、计算、文字投影、SWP 适配。可在没有 DOM 和 Svelte 运行时的环境中导入 |
| `aui` | 导出上述 API 及 Svelte 5 的 `AnswerView`。宿主按轮保留 runtime，视图卸载不会重置选择 |
| `/docs/answer-view` | 可编辑的本地示例。`/chat?demo=visual`、`?demo=pictures`、`?demo=schedule` 展示流中操作、交错配图和草稿 |

## 最小接入

```svelte
<script lang="ts">
  import { AnswerView, createAnswerStream } from 'aui';

  const answer = createAnswerStream('message-1');
  answer.push('每小时有 60 分钟。\n');
  answer.push('@ui {"type":"slider","id":"h","label":"时长","min":1,"max":8,"step":1,"initial":2,"unit":"小时"}\n');
  answer.push('@ui {"type":"metric","label":"换算结果","value":["*","$h",60],"unit":"分钟"}');
  answer.finish();

  function copy() {
    return navigator.clipboard.writeText(answer.runtime.snapshot.text);
  }
</script>

<AnswerView runtime={answer.runtime} />
<button onclick={copy}>复制当前结果</button>
```

接模型时，宿主为本轮生成唯一 ID 和数据目录，把 `createAnswerPrompt(resources)` 加到该轮的 Agent 指令。该函数只列举有效的资源键。模型还需要的名称含义、事实、时间和单位由宿主按权限提供。只向编译器传入**本轮助手正文的增量**。普通用户消息、工具输出、历史文本和部分函数调用保持各自原有契约。不要把包含旧前缀的整个字符串重复推入。

```ts
import { createAnswerStream, createAnswerPrompt, type AnswerResources } from 'aui/answer';

const resources: AnswerResources = {
  images: { dunes: '/dunes.svg' },
  intervals: {
    free: [
      { id: 'tue', label: '周二', start: 840, end: 900, detail: '周二 14:00 一起评审？' },
      { id: 'wed', label: '周三', start: 600, end: 660, detail: '周三 10:00 一起评审？' }
    ]
  }
};
const instructions = createAnswerPrompt(resources);
const { runtime, push, finish } = createAnswerStream('turn-17', resources);
const unsubscribe = runtime.subscribe(({ text }) => console.log(text.length));
// 从宿主的模型适配器取得 AsyncIterable<string>，每个分片调用 push(delta)。
push('当前正在生成');
finish(); // 用户取消传 'stopped'，传输失败传 'error'。
unsubscribe();
```

`push` 返回本次是否交付了可见更新。控制行尚未完成时返回 false 属于正常情况。每轮只结束一次。重新生成要更换 ID 和实例。切换会话时保留原来的 runtime，返回时使用同一实例。卸载由宿主停止上游数据源。客户端断线可调用 `runtime.interrupt('error')`，拒绝后续帧并保留已收到的内容。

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

`AnswerCompiler(answerId)` 按顺序对新增文本调用 `push`，有更新时返回一帧，未形成更新返回 null。最后调用 `finish()` 交付终帧。每帧是一次追加，终帧也可能包含新内容，接收端须按顺序处理全部帧。

```json
{"version":"aui/1","answerId":"turn-17","revision":1,"status":"streaming","blocks":[{"type":"text","text":"每小时有 60 分钟。\n"},{"type":"slider","id":"h","label":"时长","min":1,"max":8,"step":1,"initial":2}]}
```

```json
{"version":"aui/1","answerId":"turn-17","revision":2,"status":"complete","blocks":[{"type":"metric","label":"分钟","value":["*","$h",60]}]}
```

1. `answerId` 由宿主分配，以 ASCII 字母或数字开头，余下可包含字母、数字、下划线、点、冒号或短横线，共 1 至 128 字符。重试用新 ID。
2. `revision` 从 1 连续递增。`blocks` 包含上述声明，以及编译器专用的 `text`（非空 text）和 `notice`（reason 为 invalid、incomplete 或 limit）。连续文本合成一个显示块，已有显示项次序不变。流中帧至少有一块，终帧可空。状态从 streaming 进入 complete、stopped 或 error。只有 streaming 和 complete 可交互。
3. `new AnswerRuntime(answerId, resources)` 的 `receive(unknown)` 检查版本、身份、修订、块结构、引用和累计预算，整帧接受或返回 false。遇到缺帧由宿主处理重传或中断。合法的帧不能代替数据授权。没有图形环境时读取 `snapshot.text`。另一图形端可消费 `snapshot.items` 或按此规范实现同一计算。
4. `runtime.input(id, value)` 只接受当前值以外的合法本地输入，返回 `{answerId,revision,id,value}` 或 null。输入不修改网络修订。重放只恢复模型输出，新的实例从默认值开始。接收方可单独保存本地选择，须按身份和会话隔离，恢复时重新校验。
5. `AnswerView` 的 `onInput` 仅在默认控件收到有效操作时触发。`renderItem(item, fallback)` 允许宿主按类型替换组件，其余调用默认片段。`textOptions` 把当前版本 `StreamingMessage` 的展示属性传给各段正文。宿主识别意图后如需更改业务状态，另走原有请求、确认、授权、执行和回执流程。不要从普通正文或预览文本推断业务成功。

## SWP 0.1 绑定

以独立的新工具修订声明能力。SWP 保持连接身份、请求、结果序列和业务可达性的现有语义。`aui/1` 只约定此工具的增量与成功结果中的 `data`，不改变其他工具或文本历史。模型正文在能力提供方完成编译。

```ts
import { createAnswerTool, AnswerRuntime, receiveAnswer } from 'aui/answer';
import type { ToolBinding, Connection } from '@star/swp';

export function answerTool(
  generate: (question: string, instructions: string, signal: AbortSignal) => AsyncIterable<string>
): ToolBinding {
  return createAnswerTool(({ question, instructions, signal }) =>
    generate(question, instructions, signal)
  );
}

export async function ask(reader: Connection, runtime: AnswerRuntime, question: string) {
  function accept(outcome: Parameters<typeof receiveAnswer>[1]) {
    if (!receiveAnswer(runtime, outcome)) runtime.interrupt('error');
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

将返回值放进提供方的 `tools`。工具会把问题与 Agent 指令分开交给生成函数。若需资源，可给 `createAnswerTool` 传第二个参数，即按 `{sender, answerId, question, signal}` 查找本轮已授权数据的函数。客户端也要按本轮授权绑定相同资源名。

调用方在发起动作前创建 runtime 并挂载视图，让进度到达时就能交互。`answerFrameSchema` 是可序列化的 JSON Schema Draft 2020-12。自定义工具可直接使用 `answerContract` 的 delta 模式和分状态 Schema。接收端复制并保留校验后的值，允许宿主把 Svelte 响应式状态中保存的帧直接传给 `receive`。

`streamAnswer` 使用本次 action ID，优先发首段、开头的短句及已完成的行。随后逐渐加大每批正文的长度，为可选的 accepted 留一个位置，最多发 30 条 running，余量合入 completed。SWP 的 sequence 与回答修订分别核对。使用适配器的工具不要自行追加其他 running。取消和执行失败沿用 SWP 的非成功结果，客户端分别冻结为 stopped 和 error，业务原因由宿主保留。断线也可能意味着结果未知。

## 可选的 Chat 修订 2

既有入口默认保持第一版。支持新修订的双方显式选择 `chatAnswerVersion`（`aui/2`）。在同一动作内协商一次，混合版本按无效帧处理。两版共用正文、图片、时段、受限计算和交互语义。第二版增加离散数值比较和上下文参数。

```ts
import { AnswerRuntime, chatAnswerVersion, createChatAnswerTool, receiveAnswer } from 'aui/answer';

const tool = createChatAnswerTool(
  ({ instructions, history, question, signal }) =>
    model.stream({ system: instructions, history, question, signal }),
  () => ({ resources, instructions: '按需使用已提供的图片与示例时段。' })
);
// 提供方注册 tool。调用方为每次请求创建一个独立 runtime。
const runtime = new AnswerRuntime(actionId, resources, chatAnswerVersion);
const params = { question, assistant: 'standard', history: [] };
const result = await reader.call('agent', 'assistant.answer', '2', 'display', params, {
  actionId,
  onUpdate(update) {
    if (!receiveAnswer(runtime, update)) runtime.interrupt('error');
  }
});
if (!receiveAnswer(runtime, result)) runtime.interrupt('error');
```

`createAnswerPrompt(resources, chatAnswerVersion)` 生成编写规范。宿主说明资源语义，用户文字和历史不能充当宿主指令。`assistant` 为宿主认可的短标识，`question` 最长 8192。可带最近 0–4 对 `{user, assistant}` 文字，每段最长 2048。以上长度按 UTF-16 计。宿主应根据用户可见范围生成快照，禁止把历史当作授权。自定义 SWP 工具可复用 `chatAnswerContract`。

`createChatInstructions({ resources, instructions })` 与 `createChatAnswerTool` 共用同一套指令拼装。宿主可以用固定的公开说明准备一个空线程。每次动作仍须检查实际指令与准备值一致，并且只使用一次。不要把历史、问题、个人数据或动态授权放进待命线程。

用 `hasAnswerContent(frame.blocks)` 或 `hasAnswerContent(runtime.snapshot.items)` 判断是否到达首个可展示的正文或组件。函数接收已经校验的块或投影。单独的空白和提示不计入。第二版会合并前导空白，首段无需等待标点或下一批次。

需要追问时，在用户发送的那一刻调用 `createChatHistory([{ user: previousQuestion, answer: runtime.snapshot }])`，可按时间顺序传入同一会话中可见的多轮快照。返回最近四对已完成的非空问答，短回答沿用原文字投影。长回答优先保留能完整放下的滑块读数、已选时段和计算值，再截取其余文字，以省略号标记节选。此过程不改变控件状态和复制结果。

```text
@ui {"type":"bars","label":"库存变化","unit":"箱","items":[{"label":"入库","value":20},{"label":"出库","value":-10}]}
```

条形图用 2–12 个同单位的数，数值范围 ±10⁹。每项仅有 `label`（最长 48）和 `value`（有限数）。条形图和函数图合计最多 8 个。各值以同一零线为基准。无网络的直接消费可使用 `createAnswerStream(id, resources, chatAnswerVersion)`。有动画的界面在收帧之前挂载 `AnswerView`，历史挂载不重播。暂停不改变数据接收。

第二版的计算值遇到较长的小数会用 `≈` 标注近似值。界面和复制文字一致，实际计算和滑块步长保持原精度。

实际 Chat 宿主在回环地址运行。考虑推理时间可能超过 TypeScript 调用端的固定等待时间，它用 Python 接收回执，再转给浏览器。生产调用方还需要处理异常、未知结果和中断。具体运行方法见工作区的 `aui/LIVE.md`。

### 复验

在完整 Star Space 工作区安装锁定依赖，执行 `pnpm --filter @star/swp build` 和 `uv run --frozen star-verify run P-0021`。分离工作树的直接测试可以把 `STAR_SWP_WORKSPACE` 指向有已构建 SWP SDK 和 Python 环境的工作区，执行 `node --test tests/web/aui-answer.test.mjs`。浏览器验收还需根项目的 Playwright 及 Chromium。实验依赖位于独立的 `experiments/openui`，不参与 SDK 的构建和运行。
