# SWP 0.4 二进制接入

依据原协议发布的 pb1 字段表与绑定规则独立实现。编码选择发生在握手前。每次连接只使用一个 ALPN。错误不会触发降级或换格式重试。

| 端点 | ALPN | 固定负载 |
|---|---|---|
| Interaction | swp-interaction/0.4-pb1 | 连接、世界成员、能力、动作、结果、事件、路由错误 |
| Observability | swp-observability/0.4-pb1 | 独立认证、日志批次上报、确认、按来源查询与订阅、实例状态和只读快照 |

## 编码责任

- QUIC 的流角色、方向和帧边界与 json1 一致。帧长度使用最短 QUIC varint。帧内是 Protobuf 线格式。两类整数的编码独立实现。
- 外层只按 ALPN 选根消息。系统和能力的成功 Response 必须由原 Request 确定类型。空成功结果依然显式携带长度为零的 protobuf 数据。
- JSON Schema 工具和事件使用 Data.value。数字归一化，区分 false、0、null、空数组、空对象和字段缺失。缺省文本、失败和受理通知用 Data.protobuf 的 TextData。显式声明文本对象 Schema 时使用 Data.value。
- 读取每个帧时控制大小、字段总数和嵌套深度。检查单值重复、oneof、未知枚举、必填字段、UTF-8、对象键和线类型。路由保留转发原字节。未知业务类型不得猜测或执行。
- 先验收原版 Connector 对新 Router、World 和 Collector 的互操作，再验收自研客户端、服务端的独立对测。以具体通过的业务种类说明范围。

Protobuf 基础参考 [线格式](https://protobuf.dev/programming-guides/encoding/) 和 [字段存在性](https://protobuf.dev/programming-guides/field_presence/)。部署方可通过 [业务类型契约](business-types.md) 发布自定义 Protobuf 类型。

## watch1 可选扩展

协商及校验见[接入规范](README.md)。InteractionEnvelope 的 capability 继续使用标签 11。request、response、notice 保留标签 1–3。扩展启用时，标签 4 是独立的 changed 子类，直接携带 Changed 消息，走 DELIVERY。watch 和 unwatch 仍走 EXCHANGE，其输入输出由导出的 methods 映射指定。新增项复用目录编码，撤销项保留事件方向。原生业务类型只传类型引用，描述符仍经精确 get 和信任校验取得。

## 向其他语言交付

导出包中的固定报文使用独立命名空间 `star.swp.v04`，以线上字段号、线类型和存在性互通。导出器从编解码器使用的同一份字段表生成 `.proto`、`FileDescriptorSet` 与方法映射。这样新增字段时无需手工同步第二份表。两种消息根分别用于 Interaction 与 Observability。

- `Data.protobuf` 的内容依赖请求家族和方法，不能单凭成功响应选择类型。方法映射记录请求与成功响应的完整类型名。
- 标量显式保留存在性。生成代码仍须按接入规范检查漏填、重复字段、未知枚举、数组上限、终态顺序和来源授权。
- 线格式样例固定身份、编号和输入，供调试时比对。只用虚构实例，包含假值、零、负数、空对象与空列表。开发者可用标准 Protobuf 运行时独立解码，重编码时不要求对象字段顺序相同。
- 这些类型描述固定报文。第三方工具自定义消息继续使用[按内容哈希校验的业务描述符](business-types.md)。
