# Star Space · SWP 接入材料

这份导出只含公开契约、虚构样例和一个独立检查程序。服务地址、身份、信任的证书与授权由部署方另行提供。运行时以对端能力发现的结果为准。

| 文件 | 使用方法 |
|---|---|
| ws.schema.json | WebSocket 文本，每条消息一个 swp.0.1.json 信封 |
| interaction.schema.json、observation.schema.json | QUIC 0.4 的 json1 业务与观测信封，分开连接 |
| swp.proto、swp.pb、pb1.bindings.json | QUIC 0.4 的 pb1 消息、标准描述符、方法到消息的对应关系 |
| catalog.schema.json | 对照工具与事件契约的结构 |
| world、inbox、assistant、keeper、ferryman 的 JSON | 星港部署对外声明的工具与事件，调用权单独判断 |
| ac/1/directory.json、ac/1/world.json | 独立 AC 节点的角色授权和场景操作，和星港能力分开发布 |
| ac/1/harbor.json、ac/1/inbox.json | 启用 Profile 1 的星港。与 ac/1/directory.json 一起用于独立 AC 的现场交谈与跨端联系 |
| frames.json | 同一批示例的逻辑对象、两种 QUIC 编码与部分 WS 消息 |

## 独立验证

在解压目录运行，检查器只依赖标准 Python Protobuf 运行时。可选的第二步需要 protoc。SHA256SUMS 用于检测传输损坏，接收方应另行确认发布来源。

```sh
shasum -a 256 -c SHA256SUMS
uv run --no-project --with protobuf python -I check_contracts.py .
protoc -I . --descriptor_set_out=compiled.pb --python_out=. swp.proto
uv run --no-project --with protobuf python -I check_contracts.py . compiled.pb
```

QUIC 在流发起时先写一次流类型。每个样例从帧类型 0 开始，紧接最短 QUIC 变长整数长度和消息体。成功响应通过原请求的方法解读。PB1 的枚举值、字段存在性、对象键唯一性和终态顺序需要应用按规范复查。

WS 的动作与事件携带 revision。QUIC 使用双方约定的唯一版本。请勿把 WS 消息原样转发到 QUIC。
