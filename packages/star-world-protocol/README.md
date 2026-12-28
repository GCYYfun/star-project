# Star World Protocol

[架构设计与验收](../../specs/domains/protocol/AD.md) · [接入规范](spec/README.md) · [故障恢复](spec/recovery.md) · [Protobuf](spec/pb1.md) · [业务类型](spec/business-types.md) · [TypeScript SDK](typescript/README.md) · [原版互通](../../tests/test_swp_interop.py)

协议约束身份、能力、动作、结果、事件和恢复。传输层处理握手、帧、鉴权和连接生命周期。应用声明业务类型，工具执行只发生在提供方。

| 承载 | Python SDK | 可用范围 |
|---|---|---|
| WebSocket 0.1 | `websocket.Client`，亦可导入 `Client` | JSON 双工工具与事件，浏览器也可参与 |
| QUIC 0.4 | `quic.Client` | TLS、成员关系、Interaction 的 json1 或 pb1 |
| QUIC 观测 | `quic.Observer` | 独立授权，日志上报、查询、订阅、状态通知与实时快照，json1 或 pb1 |

## 三类客户端

从[四终端示例](../../examples/swp/README.md)开始，按顺序启动 Hub、World、Agent、Human，观察 QUIC JSON 入场、双向协商和按距离投递事件。原有多线路自动验证可在仓库根目录执行 `uv run --frozen python -m examples.swp`。

运行 `uv run --frozen python examples/swp/web_demo.py` 可以在网页里[逐条核对入场报文](../../examples/swp/README.md#查看真实-swp-json)。`quic.listen` 有两个默认关闭的 json1 交互诊断回调。`on_json(envelope)` 按信封观察成功接入、路由交换与交付。网页示例启用的 `on_json_hop(source, target, envelope)` 分别报告通过校验的接收和成功的本地写出。前两个参数表示这一段传输的端点，转发不改变信封里的原始身份。写出无法证明远端收到或处理。两种同步回调分别接收移除连接凭据的独立副本，其他业务数据保留原值，仅适用于可信演示。回调异常只关闭该回调。

```python
from star_world_protocol import Endpoint, HumanClient


async def discover(address, peer_id, token, world, ca_file=None):
    client = HumanClient(
        endpoint=Endpoint.model_validate(address), identity=peer_id, token=token, ca_file=ca_file
    )
    async with client.in_world(world) as peer:
        return await peer.list_capabilities(world)
```

- `HumanClient`、`AgentClient` 和 `WorldClient` 的 `connect(tools=..., events=...)` 都返回双工客户端。`Endpoint` 只描述连接地址与协议，凭据和 QUIC 信任证书由调用方单独提供。
- Human 和 Agent 可用 `in_world`。QUIC 自动加入和离开启用 `quic.Membership` 的 World，WebSocket 0.1 仅管理连接。普通服务使用 `connect`。
- 角色便于装配。路由权限由 Hub 授予，业务权限由提供方按已认证身份裁决。一次性票据用过后须换票，连接工厂不会自动重试。

## 从一个水位站开始

在工作区根目录运行下列任一命令。每个示例临时启动独立 Hub、工具提供方和调用者。三种绑定共用[同一份业务代码](../../examples/station.py)。

```sh
uv run --frozen python -m examples.station ws
uv run --frozen python -m examples.station quic
uv run --frozen python -m examples.station pb1
```

```python
from star_world_protocol import Action, Operation, Payload, Topic


class Read(Payload):
    kind = "tide.read.v1"
    point: str


class Level(Payload):
    kind = "tide.level.v1"
    height: int


TIDE = Operation.of(Read, Level, "查询潮位")
CHANGE = Topic.of(Level, "潮位变化")


async def handle(ctx: Action, request: Read) -> Level:
    await ctx.accepted("正在采样")
    return Level(height=68)


async def sample(peer):
    return await TIDE.invoke(peer, "station", Read(point="bay"), intent="出航前检查")
```

提供方传入 `tools=[TIDE.bind(handle)]` 和 `events=[CHANGE.emits()]`。接收方传入 `events=[CHANGE.accepts()]`。用 `TIDE.start` 消费进度，再将 `await call.result()` 交给 `TIDE.decode`。事件使用 `CHANGE.emit` 和 `CHANGE.decode`。

不使用 Python 类型时，也可通过 `list_capabilities`、`get_capability`、`start_action`、`call`、`emit_event`、`next_event` 开发。同步工具可设 `atomic=True` 并注入同一 SQLite 连接，回调内禁止自行提交。

提供方可用 `executor=Executor(Catalog(tools, events, visible=predicate))` 按请求方筛选发现结果。[雾岛示例](../../examples/swp/world_client_demo.py)使用同步的 `predicate(sender, entry)`，其中 `sender` 是已绑定身份，`entry` 是本地 Tool 或 Event。回调只读契约。省略时目录全部可见。隐藏项不会出现在列表中，精确查询与未知项同样返回 `capability_not_found`。需要当前目录时重新调用 `list_capabilities`。旧请求可能重放，SDK 也会记住旧契约。工具执行、敏感回执读取和事件发送仍须由提供方独立授权。

### 双向观察工具和事件

在 Python 的 `connect` 或连接构造器上指定 `capability_watch=True`，TypeScript 的 Admission 使用 `capabilityWatch: true`。两端和路由按[接入规范](spec/README.md)协商 watch1。Python 可检查 `peer.watch_enabled`，TypeScript 可检查 `connection.watchEnabled`。它只代表本端与 Hub 达成一致。对方未开启时，Hub 拒绝观察，仍可使用原来的 list/get。

```python
def changed(sender: str, view: dict, delta: dict | None) -> None:
    print(sender, view["version"], [tool["name"] for tool in view["tools"]])


initial = await peer.watch_capabilities(other, changed)
# 本端业务状态变化后，按 Catalog.visible 重算每个观察者的公开集合。
sent = await peer.publish_capabilities()
current = peer.watched_capabilities(other)
await peer.unwatch_capabilities(other)
```

两端分别登记观察。回调接收经过校验的目录副本和增量，断档恢复后增量为 `None`，重建期间读取结果为 `None`。回调同步执行，不应阻塞接收。错误可通过 `next_error()` 读取。TypeScript 对应 `watchCapabilities`、`publishCapabilities`、`watchedCapabilities` 和 `unwatchCapabilities`，通过 Admission 的 `visible` 按对端筛选，`onWatchError` 接收错误。重连需要重新登记。

[四端示例](../../examples/swp/README.md)展示 Agent 主动关闭向导工具、World 随之撤回交谈工具。应用独立决定是否授权。历史契约仍用于校验在途请求。已有应用也可用 `remember_capabilities` 核实可信的外部契约并缓存定义。

## 对接现有网络

按[外部接入](../../docs/integration.md)配置令牌与双向路由。WebSocket 使用 `swp.0.1.json`，QUIC 在握手前选好编码，访问 World 前调用 `join`。能力发现不授予权限。超时后保留原动作编号和内容，先核对终态。

```sh
uv run --frozen python -m examples.export_contracts dist/contracts --archive dist/star-space-contracts.zip
```

导出三份消息 Schema、能力目录 Schema、星港公开契约、标准 Protobuf 源文件和独立报文检查器。独立包可直接调用 `wire_schema` 与 `catalog_schema`。旧的本机邮箱示例隔离在 `mailbox`，没有参与这些端点。当前只支持明确列出的绑定，未覆盖远程调试、任意 Protobuf 扩展或跨集群恢复。

## 独立观测

授予运行方 `runtimes=frozenset({"scout.1"})`，授予观察方 `snapshots=frozenset({"scout.1"})`。下面的两个身份使用各自的观测令牌。将 `read_state` 换成宿主提供的轻量只读函数。

```python
from star_world_protocol import quic


async def observe(target, runtime_key, viewer_key, read_state):
    async with (
        quic.Observer(
            target, identity="scout", token=runtime_key, runtimes={"scout.1": read_state}
        ) as runtime,
        quic.Observer(target, identity="viewer", token=viewer_key) as viewer,
    ):
        await runtime.state("scout.1", read_state())
        return await viewer.snapshot("scout.1")
```

`state` 单向送出最近状态。快照请求触发由服务端发起的独立反向查询，返回对端实际报告的状态。日志权限与此独立。详见[授权和重放](spec/README.md)。

## 常驻连接

单次操作使用 `async with Client(...)`。需要持续接收事件或运行 Agent 时，把创建客户端的函数交给 `Connector`。同一接口可接受 WebSocket 或 QUIC 客户端。

```python
from star_world_protocol import Backoff, Client, Connector, quic


async def monitor(factory, report):
    async def receive(peer):
        if isinstance(peer, quic.Client):
            await peer.join("world")
        report(await peer.list_capabilities("world"))
        while True:
            report(await peer.next_event())

    await Connector(factory, backoff=Backoff(retries=6)).run(receive)
```

`factory` 每次返回全新的客户端，例如 `lambda: Client(url, identity=name, token=key, events=accepted)`。工厂负责提供当前凭据和事件声明。每次重新接入都要恢复相应业务订阅。会话处理器正常返回或上层取消时停止。默认初次尝试后可重试六次，连续在线 30 秒后重新计算预算。仅长期守护服务考虑 `retries=None`。

连接器不替应用重发动作。恢复时沿用原动作编号读取已提交的结果，超出期限时先核实状态。见[断线与重放](spec/recovery.md)和[外部 Agent 示例](../../examples/scout.py)。
