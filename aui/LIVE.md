# 在 AUI Chat 里试用真实模型

## 启动

在完整 Star Space 工作区使用项目声明的 Node 和 pnpm、uv。下列命令从仓库根运行。默认模型路径使用已登录的 Codex CLI。普通 `pnpm --dir aui dev`、`preview` 和各类演示链接仍保留离线示例。

```sh
pnpm install --frozen-lockfile
pnpm --filter @star/swp build
uv sync --frozen
pnpm --dir aui install --frozen-lockfile
codex login status
pnpm --dir aui chat:live
```

仅包含 AUI 的 Git 工作树自动使用同仓库主工作树的 SWP 和 Python 依赖。也可在有完整依赖的目录执行前三条，再从 AUI 工作树显式指定完整目录启动。

```sh
STAR_SWP_WORKSPACE=/absolute/path/to/star-space pnpm --dir aui chat:live
```

打开 [AUI Chat](http://127.0.0.1:5198/chat)。页脚显示模型名和 SWP。可用 `AUI_CHAT_PORT` 和 `AUI_CHAT_MODEL` 指定其他端口和本机登录可用的模型。首次验证环境为 Codex CLI 0.169.0、`gpt-6.3-astra`。使用 [Codex App Server](https://developers.openai.com/codex/app-server/) 临时线程的实验字段，旧版 CLI 可能不支持。模型访问沿用该登录的额度。停止宿主按 Ctrl+C。此服务限个人本机验证，不应对局域网开放或公网转发。

### 通过 Star Model 直连 OpenAI Responses

从上述安装步骤完成到 `pnpm --dir aui install --frozen-lockfile` 即可使用此入口，无需 Codex 登录。在本机 `aui/live/.env.local` 设置一行 `OPENAI_API_KEY=`，在等号后填写有效的项目密钥。该文件由 Git 忽略。已有同名进程环境变量时优先使用它。密钥不要放在前端环境变量、命令行参数、网址或提交中。

```sh
AUI_CHAT_PROVIDER=responses AUI_CHAT_TIMINGS=1 pnpm --dir aui chat:live
```

页脚会标明模型、Responses 和 SWP。只有显式选择此路径才使用 API 额度。每次发送会重新读取配置，文件密钥替换后可再次手动提交。启动时缺少密钥会报错。上游失败不切回 Codex。若计时中有 `apiStatus=401`，检查密钥是否过期、失效或存在环境变量覆盖。模型名称和思考程度须受当前 API 项目支持。

两条路径使用相同的 SWP 动作，完整生成使用同一份 AUI 编写指令。直连用 `OpenAIResponses` 的流式请求，`store=false`，角色独立，不声明工具。Star Model 的通用请求没有思考档位，宿主在各 HTTP 会话的 JSON 序列化阶段设置 `reasoning.effort`。开启预热时待命进程可向官方站点根路径发送一次不带密钥的 HEAD，发送时不会等待尚未完成的预连接。只有收到本轮动作才把密钥交给独立的模型进程。适配器的生成请求超时为 45 秒。

### Luna 文字先行

Responses 直连 `gpt-6-luna` 的修订 3 和 4 默认启用。页脚显示「文字先行 · 每轮最多两次推理」。可在启动时设置 `AUI_CHAT_TEXT_FIRST=0` 做单次生成对照。其他支持 [无推理档](https://developers.openai.com/api/docs/models/gpt-6-luna)的 Responses 模型可显式设置 `AUI_CHAT_TEXT_FIRST=1`。Codex 和旧修订仍为单次生成。

- 同一个模型以 `reasoning.effort=none` 输出简短正文。内部标志、空白和等待动效不计作首字。简单问候可直接结束，严格格式或不适于提前回答的问题可以跳过开头。
- 普通文字开头需要续写时，首行结束即可发起第二次请求。它使用当前选择的思考程度、完整 AUI 规范、同一段历史和本轮问题，首句作为普通数据供衔接。两次请求分别计费。后续增量等前段写完才进入同一条 SWP 回答。模型仍可选择仅写正文、使用现成组件或编写交互程序。
- 修订 4 把完整编写规范也交给第一条流。模型可明确选择分段绘图模式，在有用的首句后直接输出 `@app`。首句完成时并行启动用户所选思考档的简短解释。第一段 `@show` 之后，解释可以穿插在各段之间，作为同一图下的普通文字显示。若模型没有选择此模式，可能仍需等待完整推理，单次模型调用也可以使用分段语法。
- 正文按增量显示。声明完整后逐项显示组件，每段程序闭合且校验后让新增图形、控件和读数入场。停止会中断整轮生成。任一请求失败时保留已送达的内容，标明异常，不自动重发。两段可能出现重复或不一致，需单独检查内容质量。

## 怎样看出模型有选择

实际 Chat 使用 `aui/4`。如果需要操作具体图形，模型可以编写只作用于本地图形的程序。可以直接输入问题。快捷问题只填草稿，点击发送才推理。展开回复下方的「回答结构」，按阅读顺序检查组件、SWP 回执数和 AUI 帧数。可以改变题材、数字和措辞，示例不保证每次生成相同组件。

输入栏的「快速」「标准」「深入」控制下一轮的推理强度，对应 `low`、`medium`、`high`。重试沿用原轮设置。页脚可单独调整新增文字的入场效果和速度。切换这些设置不会重发问题或改变模型的输出速度。

| 可以先问 | 可以继续观察 |
| --- | --- |
| 一句话解释为什么有回声。 | 简短回答能否省略所有控件 |
| 周三到周六分别卖了 17、43、35、58 本书，最高比最低多多少？ | 是否选择条形图，柱长与单位是否一致，差值应为 41 本 |
| 振幅和频率各影响什么？想自己试几组数据。 | 流中调节滑块，观察后来的曲线和数值。追问“我刚才调到多少了？” |
| 现有插画里，哪张适合做夜行手记的封面？ | 能否从本机沙丘和雪山中选择合适的插画 |
| 下周和 Alex 评审设计稿，用示例空档让我先选个时间，看看邀请草稿。 | 改选，检查草稿和复制结果。未读取日历，不会发送邀请 |

### 程序与选择的复验

```sh
AUI_CHAT_PROVIDER=responses AUI_CHAT_MODEL=gpt-6-luna AUI_CHAT_PORT=5213 pnpm --dir aui chat:live
```

在全新的 [Luna 页面](http://127.0.0.1:5213/chat) 使用标准档。按 P-0033 原提问顺序逐轮发送，每次等待回复完成。真实推理使用已配置的 API 额度。切换浏览器标签或需要保留历史时不要刷新。

1. 先问好，再询问量子计算入门与示例。记录每轮回答结构、首段、SWP 回执、AUI 帧数及是否使用现成组件。
2. 继续询问布洛赫球及可交互的球。检查是否生成 `app`，能否拖动直接改变画面，用预设或控件改变状态并校验读数。旋转视角本身应保持物理量，单个纯态的向量模应在读数精度内为 1。
3. 继续询问量子电路和可交互电路。检查门和线路的显示、可编辑操作及输出。记录是仅能查看说明、能步进，还是确实能改变门和重新计算。对照简单的已知输入，单独标明数学错误、生成失败和缺失操作。
4. 用无关主题验证同样的接口，例如让模型做可拖动的矢量合成图。放大、键盘和指针操作不应产生新的模型请求。展开结构查看实际选择，追问可见读数。程序有生成成本，回答完成不保证领域计算一定正确。

产品不预置题目、主题程序或选择规则。测试检查 `@app` 半包、越界、VM 执行上限、手动操作和追问，不能代替在线观察。详细协议见 [INTERACTIVE.md](INTERACTIVE.md)。

## 传输和权限

1. [Chat](src/routes/chat/live.ts) 在用户发送或重新回复时创建新动作。页面只保留内存会话。仅提交文字、个人助手的思考程度和本对话最近至多四轮成功问答的文字投影。每段历史至多 2048 个 UTF-16 单位，当前问题至多 8192。较长的历史回答会优先保留发送时的读数、已选时段和计算值。单独调节控件没有网络操作。没有附件和录音上传入口。
2. [回环宿主](live/server.mjs) 检查 Host、Origin、请求标记、结构和大小。最多同时处理四次请求。SWP 进程可先加载依赖。在本机创建 [Gateway 和 Python 调用方](live/gateway.py)，使用一次性票据和 WebSocket。开启预热的文字先行模式提前完成连接、认证和能力发现，其他情况在本轮请求到达后连接。只有用户提交后才绑定该轮并调用 TypeScript Agent 的 `assistant.answer` 修订 4。显式发送旧标记 2 或 3 的客户端仍使用相应修订和编写指令。浏览器只接收 SWP 校验后的 NDJSON 回执。网关票据、模型登录信息以及工具配置不进入页面。
3. Agent 由 [createChatTool](src/lib/interactive/adapters/chat.ts) 装配。描述语法、助手职责和本轮可用资源说明放进独立指令，历史与问题留在用户输入里。模型不直接选择文件或 URL。图片限两张预置插画，日程限一组标明的示例。输入没有被路由到离线关键字示例。
4. [Star Model 适配器](live/model.py) 只接收当前轮最终回答的增量。遇到工具、审批请求或不完整的上游终态会失败。Codex 路径使用空目录和无环境访问的临时线程，禁用工具并复查工具清单，初始化最长 60 秒，实际推理最长 90 秒。两条路径的 SWP 动作均最长 100 秒。关闭或停止会中断本地推理进程，已提交的请求可能已消耗额度。刷新仅清空本页内存，不改变服务方的数据政策。
5. [编译器](src/lib/interactive/compiler.ts) 把普通正文和完整的声明编译成 `aui/4` 帧。回执最多一次接受、30 次进度和一个终态。拒绝、失败和丢失终态分别提示，保留已交付文字，不自动重试。流式视图只对新增内容应用短动效，暂停和减少动态时仍可操作。
6. 程序每次 `@show` 和最终 `@end` 由本地 Worker 内的独立 QuickJS 虚拟机计算。程序段按顺序追加，输入与段更新共用一个队列。错误段保留最后一个有效画面和用户状态。界面只渲染经过校验的几何图形与原生控件。普通回答不载入该 Worker。放大和复位均只作用于当前图形，系统减少动态和手动暂停均保留操作。跨轮只带可见读数与标题，不包含程序源码或内部状态。

## 首段等待与计时

真实服务启动时并行加载 SWP 依赖和一个待命模型进程。待命阶段可以建连，只有固定角色、公开资源说明和 AUI 编写指令。在 Codex 路径中，收到经 SWP 验证的本轮动作，复核指令和可用工具后才调用 `turn/start`。思考程度在该时刻传入。收到本轮确认或发出首个 Responses 请求头后即补充待命资源，避免阻塞本轮提交，也为紧随简答的追问预留建连时间。若此前中断，在清理时补位。每个进程最多接收一个问题。浏览器间不共用线程、历史、用户选择或生成结果。停止服务会释放待命资源。

展开「回答结构」可见本轮的「首段到达」。从提交开始，计至通过校验的第一段非空正文或可展示组件。进度、空白和声明错误提示均不计入。中止或失败前没有收到内容时省略此项，重试重新计时。页面指标不包含最后的浏览器绘制时间。

在启动命令前添加 `AUI_CHAT_TIMINGS=1` 即可按轮在本机打印耗时。默认关闭。仅输出毫秒数和直连的 HTTP 状态码。未到达的阶段省略。除 `readyForMs` 和 `swpReadyForMs` 外，计时起点均为宿主收到本次请求。

| 字段 | 测量点 |
| --- | --- |
| `agentMs` | 网关与双方连接已就绪，Agent 收到动作 |
| `turnMs` | 模型适配器即将提交本轮输入，宿主收到标志 |
| `ackMs` | Codex App Server 返回 `turn/start` 的本轮标识 |
| `userItemMs` | Codex 首次报告本轮 `item/started` 且类型为 `userMessage` |
| `sentMs` | Responses 客户端触发本轮 POST 请求头发送事件 |
| `apiHeadersMs`、`apiStatus` | 收到 Responses 上游响应头的时刻和 HTTP 状态码 |
| `swpReadyForMs` | SWP 预连接就绪至绑定本轮的时间，不计入等待 |
| `continuationSentMs`、`continuationHeadersMs`、`continuationStatus` | 文字先行需要后续生成时，第二次请求发出、收到响应头的时刻和 HTTP 状态码 |
| `sceneSelectedMs` | 首流明确选择分段绘图的时刻，未选择时省略 |
| `sceneStagesMs`、`sceneClosedMs` | 宿主收到各段和闭合增量的时刻，不代表浏览器已经显示 |
| `deltaMs` | 宿主收到第一段非空模型增量，可能是声明的一部分。文字先行内部标志已被过滤 |
| `contentMs` | 编译并经 SWP 回传首个包含正文或组件的有效结果 |
| `endMs` | 本轮请求结束，包括中断 |
| `readyForMs` | 线程初始化完成到得到本轮参数的间隔。它可能发生在发送前，不能加到总用时里 |

排查时先看 `ackMs - turnMs`，它只表示本地客户端确认这一轮所需的时间。若有 `userItemMs`，可以继续分段。Codex CLI 0.169.0 的预热短问实测中，`userItemMs - ackMs` 主要落在客户端构造本轮上下文的阶段。`deltaMs - userItemMs` 包括后续客户端工作、网络、上游排队和推理。该事件不能精确标记请求发出或上游开始推理的时刻。缺少事件时仍可比较 `deltaMs - turnMs`。

`contentMs - deltaMs` 还可能包含等待后续声明或正文的时间。检查纯文字首字时，使用空历史、同一模型、标准档和同一个短问。

设置 `AUI_CHAT_PREWARM=0` 可关闭提前准备。此时每次发送才并行启动两端，可与预热对照。首次刚启动、并发请求和待命进程已退出时也可能走冷启动。两个模式都保留 SWP 和完整的模型选择能力。

以下为可选在线计时。在两台本机服务分别运行时，脚本会按轮交替顺序访问，默认每个地址发送一次「你好」，消耗对应的登录或 API 额度。只给一个地址即可单测。每次使用新页面、空历史，默认标准档。脚本只打印测量条件和结果。浏览器用回车事件到首个有可见正文的动画帧近似用户看到首字的时间（`visibleMs`）。`headersMs` 仅表示已收到宿主响应头。成功且 `visibleMs < 1000` 才记为一秒内可见。失败会报告并停止，不自动重试。下文多轮模式中，若仅本地程序运行失败，脚本保留失败记录并继续剩余问题，最终返回非零退出码。

```sh
# 在两个独立终端启动已经构建的真实 Chat
(cd aui && AUI_CHAT_TIMINGS=1 node live/server.mjs)
(cd aui && AUI_CHAT_TIMINGS=1 AUI_CHAT_PREWARM=0 AUI_CHAT_PORT=5199 node live/server.mjs)
# 各发送三次
AUI_CHAT_ROUNDS=3 node tests/web/aui-live-latency.mjs http://127.0.0.1:5198 http://127.0.0.1:5199

# 在另一个终端单独启动直连服务，然后按需测量
(cd aui && AUI_CHAT_PROVIDER=responses AUI_CHAT_TIMINGS=1 AUI_CHAT_PORT=5211 node live/server.mjs)
AUI_CHAT_ROUNDS=3 AUI_CHAT_SETTLE_MS=5000 node tests/web/aui-live-latency.mjs http://127.0.0.1:5211
```

`AUI_CHAT_SETTLE_MS` 为每次打开新页面前预留的空闲时间，默认 0，不计入用户等待。`AUI_CHAT_EFFORT` 可选 quick、standard、deep。对照时保持预热、模型和档位一致。直连的 `deltaMs - turnMs` 包括建连、传输和上游处理，`apiHeadersMs` 不能代替 `deltaMs`。比较时单列失败次数、成功首字中位数与一秒内可见的次数。

加 `--conversation` 可从标准输入读取 JSON 字符串数组，在同一页面逐轮发送，每轮等上一轮结束。使用合成测试问题，避免把私人对话留在终端历史中。脚本只记录计时、结构和状态。适用于[文字先行的验收](../specs/domains/aui/AD.md)和上面的程序复验。

```sh
printf '%s\n' '["你好","怎样理解频率？","能让我动手试试吗？"]' | node tests/web/aui-live-latency.mjs --conversation http://127.0.0.1:5213
```

`firstContentMs` 来自回答结构。浏览器按帧检查聊天区中非透明正文字符的可见范围，记录 `visibleMs`，与 `componentMs`（首个现成组件）、`buildingMs`（开始构建程序）、`programReadyMs`（首个程序就绪）和 `finishedMs`（消息结束）区分。`drawingMs` 检查图层进入聊天可视区域，`stagesMs` 和 `lastStageMs` 记录各次本地提交，`narrationMs` 记录图下解释首次可见。还应在生成过程中实际操作并观察图形或读数改变，区分点击时间和可见响应时间。无可见文字不记为一秒内达标。建议分别记录冷启动、预热、多轮追问和失败样本。一秒是实测目标，上游耗时会波动。

## 复验

在装好 Playwright、Chromium 和以上依赖的完整工作区运行。自动回归只替换模型进程，用独立的可控分片验证真实 SWP、组件和浏览器。不会调用在线模型。

```sh
node --test tests/web/aui-live.test.mjs
uv run --frozen star-verify run aui
```

单独开启真实服务后，下列命令实际发送示例问题，打印每轮耗时、组件顺序、回执数和生成文本，并将截图写到指定目录。仅在需要在线复验时运行。退出成功表示回执、版本、页面和所生成的交互通过脚本检查。模型选择是否适合问题仍需对照上表审阅。

```sh
node tests/web/aui-live-smoke.mjs http://127.0.0.1:5198 test-results/aui-live
```
