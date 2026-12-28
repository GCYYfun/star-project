# SWP 入门 · 四个终端点亮信标

## 网页同屏观察

在仓库根目录运行 `uv run --frozen python examples/swp/web_demo.py`，打开打印出的本机网址。使用开发包时，安装 wheel 后运行 `.venv/bin/python examples/swp/web_demo.py`。无需单独启动四端。

页面按顺序启动四个 Python 进程，自动走完 22 步。四个窗口分别显示角色输出，左侧数字是步骤号，高亮行来自同一次操作。点底部进度条可跳到指定步骤，空格暂停或继续，方向键逐步查看。第 6、10、14 步可以比较不同距离下的信标事件接收者。

- **回看与重跑**　回看已执行的步骤只读历史。跳到未来步骤会依次执行中间操作。「重新运行」会启动一组新进程。
- **自由交互**　四端就绪后可在当前进度的 World、Agent 或 Human 输入框选择常用命令，按回车发送。手动发送后转为自由交互。网页只接受本示例的预设命令及有效数值。关页时自动关闭本页的四个进程，在服务终端按 Ctrl+C 停止网页服务。
- **保存回放**　将已完成的步骤保存为单个 HTML 文件，浏览器离线打开即可回看。导出内容包含本轮四端的演示输入和输出，不含接入凭据。

每个标签页独立运行。本机网页经 WebSocket 传递操作和终端输出，四端之间始终使用 QUIC JSON。Hub 的路由日志只列出动作、事件的名称和两端身份。网页用于观察所有角色，不代表 Human 在世界中的实际视野。

### 用时序图看双向协商

切换到「时序图」，也可以在本机网址末尾加 `#sequence` 直接进入。点击底部「Agent 入场」或「Human 入场」暂停在第 3 或第 4 步。「截至本步」保留此前步骤，可向上滚动。「仅看本步」聚焦当前步骤。切回「四终端」保留演示进度。

- 从上往下读。颜色对应发送方，圆点是起点。实线为请求或动作，虚线实心箭头为应答或结果，虚线空心箭头为单向事件。
- 点击第 07 条订阅申请，可看到配对的第 10 条结果。在这两条之间点第 08、09 条，查看 World 反查了什么、客户端回答了什么。切换「Agent 入场」和「Human 入场」可比较同一环节。宽屏并排显示当步时序和 JSON，窄屏用列表或下拉框选择报文。
- 默认「转发路径」按 Hub 观察顺序展示。`system.connect` 由 Hub 处理，请求和应答各一跳。对端消息先到 Hub，再由 Hub 写出，两段箭头在 Hub 处相接。点击任一段都能看到同一份 JSON。写出只代表本机写入成功，纵向间距不表示网络耗时。第 10 步可以看到 World 发给两个接收者的两份独立事件。
- 「信封视角」仅连接 `sender` 和 `recipient`。Hub 保留原始身份，Agent、Human 与 World 的 QUIC 连接都终止于 Hub。

### 双向能力变化 · 从第 18 步看起

在演示地址末尾加 `#sequence/18`，四端自动执行到向导暂停回复，时序图只显示当前步骤。点击中央「20 恢复回复」会先执行第 19 步的交谈尝试。已完成的步骤可随时回看。自由输入请在实时进度切换到「四终端」。

Agent 保持 x=2，Human 保持 x=4。左侧是 World 从 Agent 收到的目录，右侧是 Human 从 World 收到的目录。两个方向用各自的 `watch_id` 和版本号。点击中间的增量行或时序箭头查看原始信封，点收回项查看原契约。

| 步骤 | Agent → Hub → World | World → Hub → Human |
| --- | --- | --- |
| 18 · Agent 输入 `reply off` | v0 → v1，收回 `guide.reply` | v4 → v5，收回 `world.say` |
| 19 · Human 输入 `agent 你好` | 无转交 | 旧契约调用收到 `rejected` |
| 20 · Agent 输入 `reply on` | v1 → v2，新增 `guide.reply` | v5 → v6，新增 `world.say` |
| 21 · Human 再次问好 | 向导回答 World 的转交 | Human 收到问候 |

两次切换各产生两份 `capability.changed`，共四跳。第一份只在 Agent 与 World 之间传递。第二份的内容由 World 独立判断。向导走远后再开关回复，Human 的目录不变。重复输入同一个开关命令不会发报。

Agent 也可以用 `beacon off`、`beacon on` 撤回和恢复接收 `beacon.changed` 的声明。在灯塔两格内试用，分别让 World 执行 `light 3`、`light 7`，可核对方向为 `accepts` 的事件变化及实际投递。

### Human 原地不动，World 主动推送变化

进入时序图并选「仅看本步」。从第 15 步开始，观察 Human 停在 x=4 时，Agent 移动会改变哪些能力。移动步骤下方的刻度按已确认的位置绘制，只有观察台能看到全局位置。

| 步骤 | 实际变化 | World 发给 Human 的目录增量 |
| --- | --- | --- |
| 15 | Human 从 x=3 到 x=4 | 目录不变。只有移动动作和结果。 |
| 16 | Agent 从 x=0 到 x=2，与 Human 相距 2 格 | v3 → v4，只新增 `world.say`。Human 离灯塔仍有 4 格。 |
| 17 | Human 原地问好 | 直接使用刚收到的契约，World 转交 Agent。 |
| 22 | Agent 恢复回复后回到 x=0 | v6 → v7，只收回 `world.say`。 |

点第 16 步的 `capability.changed`，可看到 `added.tools` 中的完整契约。第 18 步的 `removed.tools` 只有名称和版本。新增项、未变项、已收回项都能追溯到提供定义的真实报文。左侧显示入场反查和目录历史，右侧显示按接收者重建的目录。勾号来自接收进程的本地核对结果。

**一次移动，两份不同的增量**　跑完第 22 步，切换到「四终端」，在 Agent 输入 `world move 4`。Agent 离开灯塔的感知范围，收回 `beacon.changed`。Human 留在 x=4，获得 `world.say`。回到「时序图」，点左侧同一步的 Agent 和 Human 两行，可分别核对各自的目录和报文。

### 入场与信标感知

第 03、04 步入场时，用第 06 条对比 World 给两端的目录。Agent 和 Human 都能移动，Agent 独有点灯工具。第 09 条是 World 收到的反向目录，只有 Agent 提供 `guide.reply`。双方分别观察对方的目录。Human 声明愿意接收信标变化，World 在 6 格外不公开信标事件。

| 步骤 | Human 位置 | World 的增量 | 当前生效的事件 |
| --- | --- | --- | --- |
| 04 | x=6 | 入场取得 v0 基线，含协商、观察和移动工具 | 无 |
| 07 | x=4 | 新增 `beacon.locate` | 无 |
| 08 | x=2 | 一条通知新增 `world.say` 和 `beacon.changed` | 信标事件 |
| 12 | x=3 | 同时收回交谈和信标事件，保留定位 | 无 |

第 05 步尝试按名称查询隐藏工具，得到 `capability_not_found`。第 13 步特意用已知的旧契约尝试交谈，World 按当前距离拒绝。历史契约只用于校验，不能扩大权限。

### 查看真实 SWP JSON

等第 4 步完成后，点击 World 终端中带 `{}` 的协商行，或点击顶部的「查看报文」。演示会暂停。选择「Agent 入场」或「Human 入场」可对照同一环节。左侧按 Hub 观察到的顺序排列，窄屏用下拉框切换。右侧展示选中报文的方向、摘要与 JSON。「查看请求」和「查看应答」可以在配对的两条报文间切换。使用「展开全部」查看工具和 Schema，「复制」得到所选报文的完整脱敏 JSON。

| 入场报文序号 | 实际交换的信息 |
| --- | --- |
| 01–02 | 客户端与 Hub 通过 `system.connect` 确认 SWP 版本。网页收到的数据已移除接入凭据。 |
| 03–04 | 客户端通过 `system.join` 提交客户端类型，World 返回介绍。 |
| 05–06 | 客户端向 World 发起 `capability.watch`，登记并获取工具、可发布的事件和目录版本。 |
| 07 | 来访者用 `world.negotiate` v4 的 `follow` 声明持续关注可见的信标事件。 |
| 08–09 | World 反向发起 `capability.watch`。两端均声明能接收信标事件。Agent 还提供 `guide.reply`，Human 的工具列表为空。 |
| 10 | World 返回当前生效的业务事件与初始位置，`refs` 指向第 07 条的 `action_id`。 |
| 11–12 | 仅 Human 自动执行一次 `world.inspect`，读取当前位置能看到的内容。 |

网页从示例 Hub 的 QUIC JSON 应用层取得本轮实际信封，格式化后按步归档。线上省略的字段不会从 SDK 本地对象补回。查询和应答按双方身份、消息家族、`request_id` 关联。事件各自独立，一次点灯可对应不同接收者的多条事件。启动提示、帮助和进程就绪行没有对应报文。保存的离线 HTML 包含本轮已完成步骤及其报文，旧的纯日志回放不含报文。

## 手动运行

在项目根目录打开四个终端，使用 Python 3.13+ 和 uv。依次运行下面四行，每个终端一行，看到上一个进程就绪后再启动下一个。

```sh
uv run --frozen python examples/swp/hub_demo.py
uv run --frozen python examples/swp/world_client_demo.py
uv run --frozen python examples/swp/agent_client_demo.py
uv run --frozen python examples/swp/human_client_demo.py
```

若使用解压的 SDK，先运行下方开发包安装命令，将上述命令中的 `uv run --frozen python` 换成 `.venv/bin/python`。

| 终端 | 启动后观察什么 |
| --- | --- |
| 1 · Hub | 在 `127.0.0.1:18724` 监听 QUIC 0.4 JSON。依次显示三个身份连接。 |
| 2 · World | 接入 Hub，等待成员加入。显示加入、反向查询、对话裁决和事件接收者。可随时输入 `light 1` 至 `light 10`。 |
| 3 · Agent | 加入雾岛，确认 World 提供调光工具和信标事件，收到 World 对接收能力和答复工具的确认。可输入 `world move 0..6` 移动，用 `reply off` 和 `reply on` 开关回复。 |
| 4 · Human | 加入雾岛，确认观察、移动和目录通知。即使停在原地也能收到目录增量。可以连续输入命令。 |

### 走近再走远

灯塔在 x=0，Agent 从这里出发。Human 从 x=6 出发。`world move N` 把人移到坐标 N，范围为 0 到 6。下表中的命令应在指定终端逐条输入。

| 终端 | 命令 | 可核对的结果 |
| --- | --- | --- |
| Human | `world inspect` | x=6，只看到海雾。 |
| Human | `agent 你好` | 第 05 步。尚未发现 `world.say`，精确查询 `capability.get` 返回 `capability_not_found`，没有发送交谈动作。 |
| World | `light 3` | 只有 Agent 收到 `beacon.changed`，亮度 3。 |
| Human | `world move 4`，可再输入 `world locate` | 看见灯塔轮廓。定位工具只给出灯塔位置和距离。 |
| Human | `world move 2` | 收到交谈工具和信标事件的增量，信标订阅生效。看到当前亮度 3 和附近的 Agent。远处错过的事件不会补发。 |
| Human | `agent 你好` | 收到向导答复。 |
| Human | `agent 请帮我点亮信标` | Agent 调用 World。两端各收到亮度 8 的事件，Human 还收到 Agent 的答复。 |
| Human | `world inspect` | 读回亮度 8、版本 2。也可用 `agent light 5` 指定其他亮度。 |
| Human | `world move 3`，再输入 `agent 你好` | 第 12–13 步。停止接收信标事件，目录通知保留。SDK 记得旧契约，发出 `world.say`，World 按当前距离返回 `rejected`。 |
| World | `light 7` | 只有 Agent 收到新事件。Hub 的连接与路由全程未变。 |

然后依次在 Human 输入 `world move 4`、在 Agent 输入 `world move 2`，在 Human 输入 `agent 你好`。按上方第 18–21 步操作后，让 Agent 输入 `world move 0` 走远。也可在向导靠近时让 Agent 正常退出，观察 Human 收到交谈工具收回通知。

退出时在 Human 输入 `quit`，在 Agent 输入 `quit`，在 World 输入 `quit`，最后在 Hub 按 Ctrl+C。正常退出的参与者会发送 `system.leave`，World 清除其位置。重启 Hub 后需重新启动三个客户端。

### 对照源码

1. `hub_demo.py` 只验证身份和转发报文，三个身份之间的网络路由都开放。每轮使用独立的本地凭据与证书，放在同机同一用户的 `examples/swp/.star-space/swp-demo/`，正常退出时清理。用 `SWP_DEMO_PORT=0` 启动 Hub 可选择空闲端口。并行运行多组时，为每组四个进程设置相同且组间独立的 `SWP_DEMO_DIR`。
2. `demo_common.py` 用 `capability_watch=True` 启用 SWP 0.4 的 watch1 扩展。双方各自用 `watch_capabilities` 取得基线。SWP SDK 校验并维护目录，断档时重新观察。示例只检查场景需要的契约。旧四端需同步更新。
3. `human_client_demo.py` 把交谈交给 World 的 `world.say`。World 检查双方是否已协商、是否相距不超过 2 格、向导是否提供匹配的回复工具，决定是否转交 `guide.reply`。即使路由可达，`agent_client_demo.py` 也会拒绝 Human 直接调用。World 可以读取转交的内容。Agent 只识别示例命令，不需要模型。
4. Agent 和 World 都以 `Catalog.visible` 筛选目录。状态改变后调用 `publish_capabilities`，SWP 只推送差异。World 在 `changed` 中核对对端的可见目录。向导的回复能力与双方距离决定对话，信标距离、关注和接收声明决定事件投递。移动通知和结果各自传输，先后次序以实际报文为准。

本例只维护进程内状态。异常断线和主动离场语义不同，没有自动清理失联成员或恢复会话的机制。需要干净的初始状态时依次重启四端。

## 自动验证 · Star Gateway 多线路

四个独立进程分别运行 Gateway、Human、Agent 和 World。启动器负责临时端口、证书、票据和退出清理。业务消息全部走 SWP，Agent 另用 Star Model 调用本机 Gateway 的 HTTP 接口。无需游戏、模型密钥或已有存档。

### 运行

在 Star Space 根目录使用 Python 3.13+ 和 uv。

```sh
uv run --frozen python -m examples.swp
uv run --frozen python -m examples.swp mixed --level 8 --json
```

如果拿到的是开发包，在解压目录执行以下命令。uv 会安装所需第三方依赖。

```sh
shasum -a 256 -c SHA256SUMS
uv venv --python 3.13
uv pip install python/*.whl
.venv/bin/python -m examples.swp
```

默认依次执行四种模式。`--level` 范围为 1 到 10，默认 7。`--json` 每行返回一组核对后的结果，包含任务、世界动作、事件和回执编号。任一断言失败时进程以非零状态退出。

| 模式 | Human 联系 Agent、读取 World | Agent 操作 World |
|---|---|---|
| `ws` | WebSocket 0.1 | WebSocket 0.1 |
| `json1` | QUIC 0.4 JSON | QUIC 0.4 JSON |
| `pb1` | QUIC 0.4 Protobuf | QUIC 0.4 Protobuf |
| `mixed` | WebSocket 0.1 | QUIC 0.4 Protobuf |

混合模式下 Agent 与 World 各持有两条连接。World 的 WS 端只读，QUIC 端允许获授权的 Agent 写入。两端使用同一份世界状态。Gateway 按各自的绑定路由，跨线路的工作由 Agent 协调。

### 核对一次委托

1. Human 发现 Agent 的 `guide.request`，向 World 查询初始状态。直接修改亮度应收到 `operator_required`，版本仍为 0。
2. Human 委托 Agent。Agent 返回 `accepted`、`running`，再调用 World 的 `beacon.light`。World 写入状态并发出 `beacon.changed`。
3. Agent 按动作编号核对事件和操作结果，通过 `/star/v1/generate` 生成回报，再发送 `guide.report` 和 `completed`。Human 比较私有事件、回执与世界读回结果。
4. Human 退出。启动器为同一会话换票，启动新进程重放原委托。`outcome` 与 `replayed_outcome` 必须相同，世界版本仍为 1。撤销后再次换票应失败。

### 换成自己的实现

`examples/swp/` 下的 `contracts.py` 声明业务类型与能力。`human.py`、`agent.py`、`world.py` 分别演示三个客户端。`run.py` 只向对应进程传递所需凭据，管理令牌留在受信启动器与 Gateway。`gateway.toml` 声明本地路由，`worker.py` 负责装配。

这是通信验证。Agent 按固定流程执行，模型提供方为离线 Echo。状态和回执保存在进程内，只验证提供方持续运行时的会话重连。长期身份、服务重启与离线收信需要单独的持久化机制。
