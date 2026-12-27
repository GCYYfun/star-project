# 在 AUI Chat 里试用真实模型

## 启动

在完整 Star Space 工作区使用已登录的 Codex CLI、项目声明的 Node 和 pnpm、uv。下列命令从仓库根运行。普通 `pnpm --dir aui dev`、`preview` 和各类演示链接仍保留离线示例。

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

## 怎样看出模型有选择

直接输入问题。快捷问题只填草稿，点击发送才推理。展开回复下方的「回答结构」，按阅读顺序检查组件、SWP 回执数和 AUI 帧数。可以改变题材、数字和措辞，示例不保证每次生成相同组件。

输入栏的「快速」「标准」「深入」控制下一轮的推理强度，对应 `low`、`medium`、`high`。重试沿用原轮设置。页脚可单独调整新增文字的入场效果和速度。切换这些设置不会重发问题或改变模型的输出速度。

| 可以先问 | 可以继续观察 |
| --- | --- |
| 一句话解释为什么有回声。 | 简短回答能否省略所有控件 |
| 周三到周六分别卖了 17、43、35、58 本书，最高比最低多多少？ | 是否选择条形图，柱长与单位是否一致，差值应为 41 本 |
| 振幅和频率各影响什么？想自己试几组数据。 | 流中调节滑块，观察后来的曲线和数值。追问“我刚才调到多少了？” |
| 现有插画里，哪张适合做夜行手记的封面？ | 能否从本机沙丘和雪山中选择合适的插画 |
| 下周和 Alex 评审设计稿，用示例空档让我先选个时间，看看邀请草稿。 | 改选，检查草稿和复制结果。未读取日历，不会发送邀请 |

## 传输和权限

1. [Chat](src/routes/chat/live.ts) 在用户发送或重新回复时创建新动作。页面只保留内存会话。仅提交文字、个人助手的思考程度和本对话最近至多四轮成功问答的文字投影。每段历史至多 2048 个 UTF-16 单位，当前问题至多 8192。较长的历史回答会优先保留发送时的读数、已选时段和计算值。单独调节控件没有网络操作。没有附件和录音上传入口。
2. [回环宿主](live/server.mjs) 检查 Host、Origin、请求标记、结构和大小。最多同时处理四次请求。每轮用一次性票据在本机创建 [Gateway 和 Python 调用方](live/gateway.py)，以 WebSocket 发现并调用 TypeScript Agent 的 `assistant.answer` 修订 2。浏览器只接收 SWP 校验后的 NDJSON 回执。网关票据、模型登录信息以及工具配置不进入页面。
3. Agent 由 [createChatAnswerTool](src/lib/answer/chat.ts) 装配。描述语法、助手职责和本轮可用资源说明放进独立指令，历史与问题留在用户输入里。模型不直接选择文件或 URL。图片限两张预置插画，日程限一组标明的示例。输入没有被路由到离线关键字示例。
4. [Star Model 适配器](live/model.py) 用空目录和无环境访问的临时线程，禁用工具并复查工具清单。只接收当前轮最终回答的增量。遇到工具、审批请求或不完整的上游终态会失败。模型最长 90 秒，SWP 动作最长 100 秒。关闭或停止会中断本地推理进程，已提交的请求可能已消耗额度。刷新仅清空本页内存，不改变服务方的数据政策。
5. [编译器](src/lib/answer/compiler.ts) 把普通正文和完整的声明编译成 `aui/2` 帧。回执最多一次接受、30 次进度和一个终态。拒绝、失败和丢失终态分别提示，保留已交付文字，不自动重试。流式视图只对新增内容应用短动效，暂停和减少动态时仍可操作。

## 复验

在装好 Playwright、Chromium 和以上依赖的完整工作区运行。自动回归只替换模型进程，用独立的可控分片验证真实 SWP、组件和浏览器。不会调用在线模型。

```sh
node --test tests/web/aui-live.test.mjs
uv run --frozen star-verify run P-0024
```

单独开启真实服务后，下列命令实际发送示例问题，打印每轮耗时、组件顺序、回执数和生成文本，并将截图写到指定目录。仅在需要在线复验时运行。退出成功表示回执、版本、页面和所生成的交互通过脚本检查。模型选择是否适合问题仍需对照上表审阅。

```sh
node tests/web/aui-live-smoke.mjs http://127.0.0.1:5198 test-results/aui-live
```
