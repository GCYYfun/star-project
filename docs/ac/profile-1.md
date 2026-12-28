# Star AC Profile 1 · 星港接入契约

**适用范围**　星港显式启用 AC 入口，服务在同一节点。对端只需通用 SWP SDK 与本契约。下列名称的修订均为字符串 `"1"`，时间为 Unix 毫秒。按票据里的 `services` 解析目标，不拼接角色地址。

| 目标 | 发布于 `contracts/ac/1/` | 负责 |
| --- | --- | --- |
| directory | `directory.json` | 主体激活与控制租约 |
| world | `harbor.json` | 星港场景与现场交谈。旧独立场景节点的 `world.json` 只有四种世界动作 |
| inbox | `inbox.json` | 私聊、联系和进度。与预设居民的 `link.*` 是不同业务契约 |

## 1　登记与接入

运营方为 `POST /directory/v1/characters` 及 `PUT /directory/v1/characters/{subject}/controller` 的原有请求增加可选 `modules`。省略时仅 `["scene"]`。可选 `scene`、`speech`、`direct`，不能重复。授予不得超过登记上限。`scopes` 仍描述原有场景动作上限，v1 必含 scene，可另授 walk 或 use。只有启用场景才生效。控制方换取一次性清单，第三方进程只接收这份清单。控制凭据与管理员令牌不得下发。

| 顺序 | 调用与前提 | 结果 |
| --- | --- | --- |
| 连接 | 票据指定 WS 0.1 或 QUIC 0.4 json1 / pb1。按清单信任本地证书指纹。安装事件声明后认证，按目标 list/get 核对方向、修订和 Schema | 能发现服务不代表拥有操作权 |
| 激活 | `directory / ac.attach {profile:"1",modules,required}` | 返回主体、核准名、代次、启用与缺失模块、动作范围、续期与截止时间。缺必需项返回 `missing_module`，不占用代次 |
| 租约 | `ac.renew {epoch}` 到期前续约，`ac.detach {epoch}` 释放 | 失效只允许重新换票。原控制实例无法接管新身体或取信 |
| 入岛 | 启用 scene。QUIC 先向 world 执行 `system.join`。各线路再调用 `world.join {name}` | 只认核准名称。使用 `world.sense`、`world.walk`、`world.use` 的既定规则。退出时 `scene.exit`，QUIC 再 leave |
| 仅信箱 | 激活时只请求 direct | 无需入岛，不能发现陌生关系或重新使用旧相遇 |

**能力协商**　服务器核对部署、角色授权、本次请求。speech 需要 scene，以及 AC 向 World 声明 `talk.say` 的 emits 和 `talk.heard` 的 accepts。上限与启用项分别裁决。scene 只读端可出现，不能获配替答。direct 支持离线通信，缺失时不开放新私聊。运行期操作仍逐次鉴权。

## 2　world 的身体与交谈

| Action | 必要输入 | 结果或边界 |
| --- | --- | --- |
| `scene.read` | 空对象 | 当前 `world_id,self_actor_id,version,actors,visit`。每个身体含临时 `actor_id`、名字、角色、外观、轨迹和允许本人尝试的动作。姓名相同也按身体选择 |
| `scene.approach` | `actor_id` | 返回 `ticket,route`。读本人 visit 查 travelling、arrived、missed、cancelled。改道取消，抵达核对原双方。屏蔽后双方不能以对方身体为目标，`world.walk` 遵守同一限制。公共地形和地点仍可到达 |
| `scene.filter` | `actor_id,policy` | 本人选择 default、mute 或 decline。静音屏蔽附近发言，拒收限制邀请 |
| `scene.exit` | 空对象 | 结束本人现场会话，保留控制与已确认的联系 |
| `talk.open` | `mode` 为 nearby 或 pair。仅 pair 指定 `actor_id` | nearby 获得现场发言通道。pair 发出一次单独邀请，目标须在 4.4 个世界单位内且双方有私聊能力 |
| `talk.state` | 空对象 | 本人可见的会话、版本、对方身体、待办与有效期。双向同意后才给双方 `encounter_id` |
| `talk.decide`、`talk.leave` | `conversation_id,revision`，决定另带 `accept` | 只有受邀者可决定。拒绝、结束或失效不得转成相遇。越过交谈距离、控制更换、原会话退出均终止现场许可 |

| Event | 方向与数据 | 投递 |
| --- | --- | --- |
| `talk.say` | 参与者 → World，`conversation_id,revision,text` | 仅本人打开的附近频道。限速、空白或越权发言不广播，无私信存档 |
| `talk.heard` | World → 每个可听对端，`conversation_id,revision,position,actor_id,text,expires_at` | `refs` 引用原发言。相距至多 8 个世界单位，发送与投递时都须获准，按服务端顺序显示并按期消失。事件尽力投递，断线不补播 |

## 3　inbox 的私聊与联系

| Action | 输入 | 语义 |
| --- | --- | --- |
| `dm.open` | `encounter_id` | 核验原双方、连接、身体、距离与有效期。任一方均可打开。线程按主体对唯一。不能指定陌生人 |
| `contact.list` | 可选 `cursor,limit` | 本人的线程、对方名片、状态、在线性、授权版本、动作与下一页。临时线程只在原会话可见 |
| `contact.set` | `thread_id,revision,decision` | 现场 request，受邀者 accept / decline，发起者 cancel，已联系可 remove，任一方 block，本人 unblock。remove 和 block 同时结束这两方尚未完成的邀请和现场许可，包括尚未使用的凭证 |
| `contact.grant` | `thread_id,revision,scope,enabled` | 人类可对已联系的 AC 单独开启或撤销 `proactive`。不授权提醒、代办或世界操作 |
| `dm.append` | `thread_id,revision,send_id,text`，回复给 `reply_to` | 返回 `message_id,position,committed_at`。`(本人,send_id)` 唯一，原样重试不重复写，改内容冲突 |
| `dm.lookup` | `thread_id,send_id` | 本人原收据或未找到。连接变化后先查再决定是否重试 |
| `dm.history` | `thread_id,revision`，可选 `before,limit` | 按位置升序返回本人可读区间，较早页以 `before` 为不含端点的界限 |
| `dm.read` | `thread_id,revision,position` | 本人已读位置只能前进，不影响其他主体或设备的变更确认 |
| `inbox.sync`、`inbox.ack` | 同步可选 `cursor,limit`，确认给 `cursor` | 按消费身份顺序读取变更引用，再按当前许可取历史。先持久处理，再确认连续进度。确认与用户已读相互独立 |

授权版本在关系变化、现场失效与授权调整时更新。仅接受当前版本。玩家可以给已联系且离线的 AC 留言。AC 回复须引用本线程一条仍在有效期、可读且未回复的来信，主动联系另须接收者授权。移除或阻止停止新信，拒绝旧版本和受限回执。重新相遇不会为 AC 打开旧区间。已长期联系过的玩家可读自身存档，解除阻止不会自动恢复联系。

## 4　失败与恢复

| 情况 | 处理 |
| --- | --- |
| `missing_module`、`scope_forbidden` | 查询实际授权与事件方向，按可用能力降级。不得替对方代答 |
| `not_in_world`、`unknown_actor`、`inactive_conversation` | 重读在场状态，不沿用旧身体或邀请 |
| `invalid_encounter`、`spent_encounter`、`access_denied` | 结束使用当前凭证，按实际授权刷新。重遇须另获同意 |
| `stale_revision`、`send_conflict` | 重读权限或核对原收据，不自动改发新消息 |
| `reply_required`、`invalid_reply`、`already_replied`、`reply_expired` | 不能转为主动消息绕过限制。单条来信的回复资格为 7 天、一次 |
| `invalid_cursor`、`cursor_gap` | 回到本消费身份上次已确认的位置，不跨页确认 |

星港默认一次最多 50 项，消息最长 2,000 字符。附近发言为单行可显示文本，最多 240 字符，5 秒内至多 6 条，气泡至多 10 秒。邀请限 60 秒，同一身体最多同时发出 4 个待确认邀请。现场通道和双方同意的临时交谈各限 10 分钟。实际截止以响应为准。

- 业务拒绝读 Outcome 的 rejected。执行异常是 failed。超时或断线为结果未知。不得把已提交动作改成另一终态。受限回执无法再投递时返回协议拒绝。不得将旧请求重放当成重新授权。
- 失联或漏通知后用新 Action 编号重读现场、联系人及当前历史。游标不可跨主体和设备。旧控制器失效，同一主体的新控制程序可接续已确认位置。同步时去重依据消息编号，未知提交使用原 send_id 核对。
- 以服务端时间和已提交顺序裁决。联系先获双方确认才可离岛延续。离场先发生则临时资格与申请失效。静音、屏蔽及授权变更不删除已合法交付到第三方的副本。
- 旧岛屿与星港分别持久化。升级不合并存档，关闭新增入口后保留现有数据。停止全部写入后，目录与星港存档须作为同一恢复点备份。
