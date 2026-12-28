# Star World Protocol 接入规范

**依据**　SWP WebSocket 0.1 会话与消息 Schema，SWP 0.4 Interaction、Observability 及 QUIC json1 与 pb1 绑定。下面定义本项目的互操作范围。版本号属于不同承载，双方必须显式选择。

## 1. 公共语义

身份由部署预先登记，连接认证只绑定该身份。Router 按已绑定来源与目标的双向许可路由，工具提供方另行授权。能力发现不授予调用权。所有固定字段严格校验，扩展数据只能放入契约标明的业务字段。

```json
{
  "id": "env-70",
  "sender": "guest",
  "recipient": "world",
  "type": "capability",
  "payload": {
    "type": "request",
    "content": {"request_id": "r-8", "method": "list", "input": {}}
  }
}
```

每个信封有新的非空字符串 id。可选 timestamp 使用 Unix 毫秒整数，WS 的 system 帧不带此字段。单条 UTF-8 JSON 上限 1 MiB。拒绝重复键、孤立代理项、非有限数和越界整数。整数范围为 ±(2⁵³−1)。来源和接收方区分大小写。

| 家族及子类 | 字段与不变量 |
| --- | --- |
| capability.request | request_id、method、input。list 输入为空对象，get 以 kind/name/revision 精确选择，event 还需 direction |
| capability.response | 反向返回同一 request_id，output、error 二选一。list 返回 tools、events 两个数组，get 返回 contract |
| message.action | action_id、name、params。intent 和 revision 见版本表。重投保持逻辑内容 |
| message.outcome | outcome_id、refs、status、sequence、data。当前执行约定 refs 只含一个 action_id |
| message.event | event_id、name、data，可选非空且去重的 refs。事件不能替代动作终态 |
| system.route_error | related_envelope_id 关联某一次提交。delivery 描述该次转发，不推断此前提交的结果 |

工具声明 name、revision、description、input_schema，可选 output_schema 与 update。update.mode 取 delta 或 snapshot。事件声明 name、revision、description、direction，可带 schema。声明方用 emits 或 accepts 表达方向。两端分别校验，缺省业务输出、更新或事件数据为仅含非空 text 的对象。星港使用根类型为 object 的 JSON Schema Draft 2020-12。应用错误为 code、message 和可选 details 对象。

### 持续观察能力目录（watch1 扩展）

已有 list/get 无变化。WebSocket 按顺序提出 `swp.0.1.watch1.json` 和原子协议，选择前者才启用。QUIC json1 和 pb1 在 system.connect 的 versions 中提出 `0.4+watch1` 与 `0.4`，选择前者才启用。Hub 仅在两端都启用时转发扩展。旧端仍可通过同一基础绑定使用原操作。扩展失败时应用可显式选择 list，不能假定会收到更新。

下表只列 `type=capability` 信封。watch/unwatch 沿用 request/response 与 request_id，QUIC 使用 EXCHANGE。changed 使用独立子类，QUIC 使用 DELIVERY。目录通知无业务确认，与 message.event、业务订阅和执行授权各自独立。

| 操作 | 字段及语义 |
| --- | --- |
| watch | input 为 `{watch_id}`，由观察者生成新的非空唯一编号。提供者同时登记并返回 `{watch_id,version:0,tools,events}`，目录和同身份 list 可见集相同。新观察替换同方向旧观察。 |
| unwatch | input 和 output 均为 `{watch_id}`，只取消本请求方匹配的登记，重复取消不影响其他观察。 |
| changed | payload.type 为 `changed`。content 为 `{watch_id,base_version,version,added,removed}`。前后版本为连续非负安全整数。added 含 tools、events 两个完整契约数组。removed 同分两组，只给 name、revision，事件另给 direction。至少一个增减，同一选择键唯一。 |

收发两端各自维护有向观察，按已认证身份和编号匹配。仅集合变化才推送。SDK 先核对完整差异再更新可见目录，未变项保留。相同名称和修订的工具、相同名称修订及方向的事件不得重定义。历史契约仍用于在途校验，不证明当前可见或获准执行。重复或陈旧的版本、未知来源或编号不改变目录。发现缺口或增减与本地基线不符时重新 watch。跨流先到的差异在匹配基线后应用，缓冲溢出重新同步。恢复失败向应用报告，重连需重新建立观察。单向通知不保证断线补发。

## 2. 交互与恢复

- 结果从 sequence 0 连续编号。可选 accepted 只允许在 0，随后可有多个 running。completed / rejected / failed / cancelled 是唯一终态。rejected 仅限尚未受理。失败和取消用 text 说明。
- 执行键是发送方、目标和 action_id。相同提交重放原有 outcome_id 和内容，新信封使用新 id。同键不同内容报告冲突。断线、超时或序号缺口保留未知状态。用户取消等待不等于远端停止。
- 内存执行记录默认保留 60 秒。星港同步写工具采用 SQLite，业务变更与终态同事务保留 7 天。重连换身份时必须重新读世界事实，不能把新身份的动作当作原动作重放。
- 事件无确认。公共快照允许合并为最新一份，单个慢订阅者单独等待。需要可靠交付的承诺通过持久动作及终态完成。事件、遥测和成功执行相互独立。

## 3. 承载差异

| 约定 | WebSocket 0.1 | QUIC 0.4 json1 / pb1 |
| --- | --- | --- |
| 协商 | swp.0.1.json，每条文本消息一份信封 | TLS 校验证书及名称，独立 ALPN，最短 QUIC Varint + TLV |
| 接入 | system.connect 输入 token，返回 version 0.1 | system.connect 输入 versions、client、token，返回 version 0.4 |
| 成员 | 应用工具定义 | system.join / leave 指向 World。连接关闭与退出世界分开 |
| Action | intent、revision 必填 | intent 可选，不传 revision。调用前约定唯一生效版本 |
| Event | revision 必填 | 不传 revision，需唯一版本与方向 |
| 失败 | router 的 not_forwarded，执行方可回 delivery_error | CONTROL 上区分 not_forwarded 和 unknown |

QUIC 业务 ALPN 为 `swp-interaction/0.4-json1` 或 `swp-interaction/0.4-pb1`，观测 ALPN 为 `swp-observability/0.4-json1` 或 `swp-observability/0.4-pb1`。每连接一个双向 CONTROL(0)，每个公共请求一个双向 EXCHANGE(1)，业务消息走单向 DELIVERY(2)。发起方向只写一次流类型。每帧为类型 0、长度、对应编码的消息，返回方向无流前缀。结果独立投递，不能把 FIN 当成业务结果。

观测连接单独执行 observe.authenticate。records 单向上报，telemetry.upload 只确认缓冲接收。读权限按来源单独配置。当前提供查询与订阅，未开放 debug 执行。详见 [二进制绑定](pb1.md)、[第三方业务类型](business-types.md) 与 [故障恢复](recovery.md)。

## 4. 只读运行状态

观测面支持两个可选契约。两种编码共用授权检查。原服务没有配置这些权限时保持关闭。

| 方向 | 契约 | 条件 |
|---|---|---|
| Runtime → Collector | `observe.runtime.state` Notice，含 source_instance 和 state | 只有实例所属的连接可报告。断线后丢弃该连接的最近状态 |
| 观察者 → Collector → Runtime | `observe.runtime.snapshot` Request 输入 target_instance，输出 target_instance 和 state | 发起方有 snapshots 许可。实例所有者登记 runtimes，在已认证的观测通道上显式绑定只读处理器 |

快照要求对端现场回答。Collector 绑定当时的具体连接，用新的请求编号反向查询，核对来源、实例和配对关系后再回复原请求。离线、替换连接、未注册或超时都明确失败。状态通知不会充当查询结果。授权查询不会开放调试控制，日志读写权也不会继承快照许可。

同一观察者重发同一请求编号和输入时，在有界重放窗口内返回原结果。想获取新状态应发起新请求。状态值只包含公开标签，应用不得填入令牌或对话内容。
