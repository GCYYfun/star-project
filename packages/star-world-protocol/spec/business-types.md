# pb1 业务类型接入

**目标**　第三方可以分发自己的消息定义。上层继续使用工具、事件与动作回执接口，底层根据声明选择一个表示。路由器透明转发，不解析业务字节。

## 约定

- 固定协议消息按已知字段解析。业务契约可选择 JSON Schema 与 `Data.value`，也可用全限定消息名和描述符产物 SHA-256 指定 `Data.protobuf`。两者不互相回退。
- 发布方提供完整的 `FileDescriptorSet`，包含传递依赖。哈希覆盖原始字节。部署可以两端预装，也可以给指定对端预先授权确切哈希，通过 `capability.get` 获取。仅看到 `list` 的声明不代表已具备解码能力。
- 每组产物在私有描述符池解析。限制文件、类型、字段、产物大小及嵌套深度。业务数据支持普通 proto3 消息、枚举、oneof、嵌套、重复与 map。当前不提供扩展、服务生成或任意类型的网络解析。
- Python 业务字段采用原字段名。枚举使用名称，bytes 使用 Base64，64 位整数使用十进制字符串。协议层保持字节与逻辑对象的区分。值域、位置、授权等业务前置条件由提供方验证。

## SDK

发布方在部署目录预备 `island.pb`，包含 `island.Waypoint` 和全部依赖。把 `digest` 通过可信配置独立交给调用方。

```python
from pathlib import Path
from star_world_protocol import Tool, quic

published = quic.ProtobufTypes(publish=True)
digest = published.register(Path("island.pb").read_bytes())
waypoint = published.reference("island.Waypoint", digest)
locate = Tool(
    dict(
        name="locate",
        revision="1",
        description="Check a waypoint",
        input_schema=waypoint,
        output_schema=waypoint,
    ),
    lambda ctx, point: point,
)
provider = quic.Client(
    target, identity="station", token=station_token, encoding="pb1", types=published, tools=[locate]
)
```

调用方只信任指定发布者提供的产物。两个 `target` 指向同一 QUIC Router，并已配置双向许可。生产中两个上下文可在不同进程独立启动。

```python
allowed = quic.ProtobufTypes(trust={"station": {digest}})
visitor = quic.Client(target, identity="guest", token=guest_token, encoding="pb1", types=allowed)
async with provider, visitor:
    point = await visitor.call("station", "locate", "1", "read", {"name": "灯塔"})
```

授权限制的是安装来源。已安装的相同哈希可由同一注册表中的其他契约引用。不同信任边界请使用不同实例。发布默认关闭，从网络取得的产物不会自动再发布。SDK 沿用 proto3 字段存在性语义，无显式存在性的默认值在解码后可省略。

## 验收

1. 两端无预置类型时，未授权下载无法提交动作。错误哈希、错名和未引用产物无法注册。
2. 重复字段、同一 oneof 的多分支、未知字段、重复 map 键和非法 packed 数据在业务处理前被拒绝。
3. 一个真实 QUIC 连接完成发现、调用、流式结果与双向事件。JSON 或 WebSocket 会话无法误用二进制声明。
4. 同一哈希下的消息与标准 Protobuf 实现双向校验字节，不载入旧项目实现。

线格式见 [Protocol Buffers 编码规范](https://protobuf.dev/programming-guides/encoding/)。
