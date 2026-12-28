# Star Gateway

[星港 AC 模式](../../docs/ac/README.md)复用 [Directory 宿主](src/star_gateway/directory/hosting.py)，由星港注入 World 与 Inbox。Gateway 只路由获准的连接。

模型入口、WebSocket Hub、QUIC 业务和观测端点可单独启动。网关只依赖 [Model](../../packages/star-model/README.md) 和 [SWP](../../packages/star-world-protocol/README.md)。一个监听器启动失败时，会逆序关闭已经启动的监听器。

**优先验证独立 Hub**　见[动态接入、启动命令与 HTTP 接口](SESSIONS.md)和[设计边界](DESIGN.md)。[受管配置](managed.toml)同时启动模型、WS、QUIC 和管理端口。外部对端无需预先写入 TOML。原始静态部署继续可用。

[Directory](docs/directory/README.md) 负责长期身份、授权、换票与租约。独立 Gateway 进程只启动配置所选的入口。若要同时运行 Directory、Hub 与世界，请使用 Game 的 `node` 部署。

## 验证三方通信

在工作区根目录执行 `uv run --frozen python -m examples.swp`。[信标示例](../../examples/swp/README.md)启动真实 Gateway、Human、Agent 和 World，逐条验证双工交互、拒绝越权、换票重连和撤销。可用 `mixed --json` 单独检查 WS 与 QUIC 协作时的事件和回执。

```sh
uv run --frozen star-gateway apps/star-gateway/managed.toml --check
uv run --frozen python -m examples.swp mixed --level 8 --json
```

`--check` 只校验配置，不读取凭据、不生成证书、不占用端口。静态路由要在同一绑定中互相授权，各对端的凭据变量相互独立，观测来源只能有一个写入方。固定端口在同类传输中不能重复。`0` 请求系统分配端口。正常启动可选 `--ready-json`，在所有监听器就绪后输出一行含 `host` 和 `ports` 的 JSON。服务是否在线另查管理状态。

## 独立服务

```sh
export STAR_GATEWAY_TOKEN="$(openssl rand -hex 32)"
uv run --frozen star-launcher up gateway apps/star-gateway/gateway.toml
```

[基础配置](gateway.toml) 在回环端口 8711 启动离线 Echo。要发布多个模型，可用下列内容替换配置。启动进程需要对应的环境变量。入口凭据与上游凭据必须分开。

```toml
http = 8711
default_model = "harbor"

[[model]]
name = "harbor"
provider = "openai"

[[model]]
name = "local"
provider = "chat"
target = "my-model"
endpoint = "http://127.0.0.1:9000/v1/chat/completions"
token_env = "LOCAL_CHAT_TOKEN"
```

单供应商可用顶层 `provider = "openai"`。内置 OpenAI 从 `OPENAI_API_KEY` 读取。自定义上游选 `chat`、`responses`、`anthropic`、`gemini` 或 `star`。部署清单绑定目标、地址和令牌来源。请求只能选择发布的别名。

## HTTP 契约

| 方法与路径 | 语义 |
|---|---|
| GET `/healthz` | 当前服务器能力 |
| GET `/v1/models`、`/v1/models/{name}` | 装配模型目录后，返回[名称列表](https://developers.openai.com/api/reference/resources/models/methods/list/)或[单项详情](https://developers.openai.com/api/reference/resources/models/methods/retrieve/) |
| POST `/star/v1/generate`、`/star/v1/decide` | Star 生成、有限选项决策。决策使用默认模型的决策能力 |
| POST `/v1/chat/completions` | OpenAI Chat Completions |
| POST `/v1/responses` | OpenAI Responses |
| POST `/v1/messages` | Anthropic Messages |
| POST `/v1beta/models/{model}:generateContent`、`:streamGenerateContent?alt=sse` | Gemini |

生成接口覆盖文本、函数声明、并行调用和关联结果，支持普通响应和 SSE。每次请求只使用一种凭据。通用方式为 Bearer 令牌，Messages 可改用 `x-api-key`，Gemini 可改用 `x-goog-api-key`。重复认证会被拒绝。不支持的字段会被拒绝。首段前的错误使用 HTTP 状态码，出流后按各协议报告失败。当前兼容范围见[格式适配器](src/star_gateway/formats)。

## Hub 与观测

- 顶层可设置 `websocket`、`interaction` 和 `observation` 端口。后两者通过 `interaction_encoding` 或 `observation_encoding` 选 `json1` 或 `pb1`。开发用证书在配置目录下生成。
- 每个 `[[peer]]` 指明 `identity`、`binding`、`token_env` 与 `targets`。双向授权后通过 `/swp` 或 QUIC 收发。独立端点不会自动在协议版本间转换消息。
- 受信后端可以通过管理 HTTP 为已开放服务签发一次性票据，或直接嵌入 [SessionHub](src/star_gateway/sessions.py)。对端仍走标准 `system.connect`。管理令牌只用于单独的本机监听器。
- `[[observer]]` 单独指定 `identity`、`token_env`、可写实例 `write` 和可读来源 `read`。部署者可用 [Python 装配接口](src/star_gateway/hosting.py) 注入自己的 TLS 证书、路由和端口。

观测配置中可另设 `runtimes = ["scout.1"]` 指定实例归属，给另一个观察者设置 `snapshots = ["scout.1"]` 授予只读快照权限。没有显式处理器的运行端不会暴露内部状态。日志读取、业务连接和快照互不授权。

## 独立客户端验证

从工作区构建三包开发包，再在空目录解压、校验摘要、安装和运行全部四种模式。

```sh
for package in star-model star-world-protocol star-gateway; do
  uv build --wheel --package "$package"
done
uv run --frozen python -m examples.package_sdk --gateway-only
uv run --frozen python -I tests/interop/release.py dist/star-gateway-sdk-0.1.0.zip --gateway-only
```

在工作区根目录运行 `uv run --frozen python -I tests/interop/http_gateway.py`。首次执行在隔离环境安装[固定版本](../../tests/interop/vendors.txt)，已有缓存时可加 `--offline`。客户端仅连接临时回环地址，不需要任何上游密钥。覆盖 Chat Completions、Responses、Messages 与 Gemini 的文本、SSE 及函数结果回传。

用量按上游已报告的字段转发。总量可能另含其他开销，缺失时不自行计算。[Messages 流](https://platform.claude.com/docs/en/build-with-claude/streaming)的第一帧提供可增量更新的用量对象。暂无计量时保留空对象，零值只来自实际报告。Gemini 同时接受 `parametersJsonSchema`、官方 Python 客户端传来的 `parameters_json_schema` 和 `parameters`，同一声明只能选择其中一种。
