# 给外部程序签发 SWP 会话

[Gateway](README.md) · [架构与边界](DESIGN.md) · [完整示例配置](managed.toml)

## 1　启动

需要 Python 3.13 和 uv。在 Star Space 根目录执行。命令只在当前终端设置四个独立的临时凭据。正式部署由受信启动器注入凭据。

```sh
export STAR_GATEWAY_TOKEN="$(openssl rand -hex 32)"
export STAR_GATEWAY_ADMIN_TOKEN="$(openssl rand -hex 32)"
export STAR_STATION_WS_TOKEN="$(openssl rand -hex 32)"
export STAR_STATION_QUIC_TOKEN="$(openssl rand -hex 32)"
uv run --frozen star-launcher up gateway apps/star-gateway/managed.toml
```

| 回环端口 | 入口 | 谁持有凭据 |
|---|---|---|
| 8721 TCP | 模型 HTTP，示例发布名为 `local` 的 Echo | 模型客户端持有 `STAR_GATEWAY_TOKEN` |
| 8723 TCP | 会话管理 HTTP | 只有受信后端持有 `STAR_GATEWAY_ADMIN_TOKEN` |
| 8720 TCP | `ws://127.0.0.1:8720/swp`，子协议 `swp.0.1.json` | 常驻服务持有自身 WS 令牌，访客只拿一次性票据 |
| 8722 UDP | QUIC 0.4，示例选 `pb1`，可改为 `json1` | 使用另一枚服务令牌。客户端验证 `.star-space/tls/localhost.crt`，证书路径相对配置目录 |

启动行表示监听器已就绪。示例里的 `station` 是被允许提供服务的身份，需要独立连接并发布契约。服务尚未上线时，状态接口会返回 `"station": false`。Gateway 不会替服务应答。独立验证用例会自动启动一个服务。

单独安装时，把三个 wheel 安装到同一个 Python 3.13+ 环境，在配置目录执行 `python -m star_gateway managed.toml`。通过 `Settings` 与 `serve` 也可嵌入已有 Python 后端。原 `gateway.toml` 保持仅模型模式。

## 2　受信后端调用管理接口

管理请求使用 `Authorization: Bearer <管理令牌>`。仅允许服务端调用，带 `Origin` 的浏览器请求会被拒绝。管理端口和模型端口分开。`{binding}` 选 `ws` 或 `quic`，对应部署所选的编码。

| 方法 | 路径 | 参数与返回 |
|---|---|---|
| GET | `/gateway/v1/status` | 受管监听器、协议、限额和可接入服务的在线状态 |
| POST | `/gateway/v1/{binding}/sessions` | `{"targets":["station"],"ttl":300}` → 201，签发会话和票据 |
| GET | `/gateway/v1/{binding}/sessions/{peer_id}` | 返回状态、目标和到期时间，不含票据 |
| POST | `/gateway/v1/{binding}/sessions/{peer_id}/tickets` | 无请求体，生成新的单次票据，旧票据失效。已连接时返回 409 |
| POST | `/gateway/v1/{binding}/sessions/{peer_id}/renew` | `{"ttl":300}`，从当前时间延长授权。不会缩短现有授权或延长旧票据 |
| DELETE | `/gateway/v1/{binding}/sessions/{peer_id}` | 立即撤销并断开，重复调用仍返回 204 |

签发结果示意，令牌位置使用占位值。

```json
{
  "binding": "ws",
  "peer_id": "peer-<随机编号>",
  "endpoint": {"host": "127.0.0.1", "port": 8720, "protocol": "swp.0.1.json", "path": "/swp"},
  "targets": ["station"],
  "state": "pending",
  "expires_at": 1797552300000,
  "ticket_expires_at": 1797552030000,
  "token": "<仅交给获准对端>"
}
```

`ttl` 按秒计，返回时间均为 Unix 毫秒。每个受管监听器独立计算容量。示例最多同时保留 128 份授权，每次最长 3600 秒。未使用票据最多有效 30 秒，不能超过会话到期时间。离线会话占用名额直至过期或撤销。

错误体为 `{"error":{"code":"..."}}`。主要错误包括 400 参数或绑定无效、401 凭据无效、403 目标未开放、404 会话已失效、409 已在线、429 达到上限。会话签发请求结果未知时，不要把同一角色同时交给两个连接。角色控制权另由业务目录裁决。

受信 Python 后端可以使用 `GatewayClient`。以下示例返回可交付给单个 Agent 的数据。应用需要先认证接收方，再通过私有通道传递结果。避免在日志中记录返回值。

```python
from star_gateway import GatewayClient


async def authorize(session, admin_token):
    control = GatewayClient(session, 8723, token=admin_token)
    status = await control.status()
    if not status.bindings["ws"].services["station"]:
        raise RuntimeError("station offline")
    ticket = await control.issue("ws", ["station"], ttl=300)
    return ticket.model_dump(mode="json")
```

`get`、`renew`、`reissue`、`revoke` 均以 `binding, peer_id` 定位会话。`renew` 另需 `ttl=...`。管理接口失败时可读取 `GatewayError.status` 和 `GatewayError.code`。

## 3　把一份票据交给 Agent

Agent 只需 SWP 客户端。以下 `grant` 由受信后端交付，`ca` 是通过可信配置取得的公开证书路径。调用的 `inspect` 由示例测试中的 `station` 实现。

```python
from star_world_protocol import AgentClient, Endpoint


async def inspect_station(grant, ca=None):
    endpoint = Endpoint.model_validate(grant["endpoint"])
    client = AgentClient(
        endpoint=endpoint,
        identity=grant["peer_id"],
        token=grant["token"],
        ca_file=ca if endpoint.binding == "quic" else None,
    )
    async with client.in_world("station") as peer:
        await peer.get_capability("station", "tool", "inspect", "1")
        return await peer.call("station", "inspect", "1", "check", {})
```

这里的 QUIC 示例服务启用了 World 成员管理。普通服务不需要 `system.join`。启用浏览器 WS 时，在 TOML 顶层将 `websocket_origins` 设置为允许的完整来源列表，例如 `["http://127.0.0.1:5173"]`。浏览器只接收专属票据。

**重连规则**　成功绑定消耗票据，断开后会话变为 `disconnected`。异常断网时，服务端可能尚未检测到断开。补票返回 409 时应退避查询会话，等状态变为 `disconnected`。受信后端确认原持有者后申请新票据，仍使用同一 `peer_id`。调用方按原编号和原内容向原提供者核对结果，受其账本保留期限制。授权过期、撤销或 Gateway 重启后需重新申请。新身份不继承旧回执。

**信任边界**　静态服务同时声明 `accepts_dynamic = true`，且被列入本次 `targets`，双方才可互发。静态服务彼此仍要双向授权。不同绑定和不同动态对端之间不直连。Hub 无权授予游戏角色、审批、私聊历史或代办权限。

## 4　复验

先运行 `uv run --frozen python -m examples.swp` 验证[三类客户端](../../examples/swp/README.md)，随后可分项复验。

```sh
uv run --frozen python -m pytest -q apps/star-gateway/tests
uv run --frozen python -I tests/interop/http_gateway.py --offline
uv run --frozen python -m pytest -q tests/test_gateway_interop.py tests/test_swp_interop.py -rs
```

- 第二条使用独立厂商 SDK 和本地测试 Provider。无缓存时去掉 `--offline` 以安装固定依赖。
- 第三条要求 `SWP_REFERENCE_PYTHON` 指向独立安装原版 SWP 和 swp-websocket 的解释器。未提供时尝试同级原项目的虚拟环境。测试跳过时无法证明互通。
- 可选的真实 OpenAI 验证使用 `uv run --frozen python -I tests/interop/gateway_live.py --live --openai-env /path/to/.env`。它只读取指定文件的 `OPENAI_API_KEY`，向真实上游发送一次生成和一次决策请求，可能产生费用。
