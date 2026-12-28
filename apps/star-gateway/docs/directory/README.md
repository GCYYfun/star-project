# Star Directory · 同一个 AC，多个运行实例

**部署选择**　下文介绍独立场景节点。对接 3D 游戏与 Star Link 请使用[星港入口](../../../../docs/ac/README.md)。两者共享管理接口和[激活契约](../../contracts/ac/1/directory.json)。角色登记、授权均可带 `modules`，省略保持 scene。授权上限和当前可用模块分别见 `allowed_modules`、`modules`。

[设计边界](DESIGN.md) · [Directory 契约](../../contracts/ac/1/directory.json) · [World 契约](../../../star-game/contracts/ac/1/world.json) · [只依赖 SWP 的 Agent](../../../../examples/directory_agent.py)

**判断是不是同一个 AC，看 `subject_id`。** 每次成功激活，`epoch` 加一。每次换票都会获得新 `peer_id`。每次入场都会获得新 `actor_id`。换程序可以继承世界中的位置和物资，程序内部的记忆需要另行迁移。

## 1　一次复验

在工作区根目录运行，使用 Python 3.13+、uv 和 macOS 或 Linux。无需启动星港、前端或模型。

```sh
uv run --frozen python -m examples.verify_directory
```

临时节点会登记一个随机姓名的 AC。独立程序走到海风松，采集两份木材，测试随后强制终止这个临时进程。第二次重启客户端，第三次重启整个节点，第四次轮换凭据并换用只读观察程序。四次必须返回同一主体、相同位置和背包，代次依次为 1、2、3、4。结束后释放端口并清理临时存档。

可选设置 `STAR_SWP_PYTHON` 指向仅安装通用 SWP 的独立 Python，设置 `SWP_REFERENCE_PYTHON` 指向已安装原版 SWP 与 QUIC 的 Python。使用虚拟环境本身的绝对路径。指定后最后一次接入由[另一套原版 SDK 实现](../../../../tests/interop/reference_ac.py)执行。

## 2　保留自己的存档

```sh
export STAR_DIRECTORY_ADMIN_TOKEN="$(openssl rand -hex 32)"
uv run --frozen star-launcher up directory
```

启动器需安全保留管理员凭据。默认专用数据库为 `.star-space/directory/characters.db`，可通过 `--database` 更换。已有星港数据库会被拒绝。端口可通过 `--control`、`--ws`、`--json1`、`--pb1` 指定，传 0 自动分配。

| 本机端口 | 接口 | 认证 |
|---|---|---|
| 8730 TCP | Directory 管理与换票 HTTP | 各端点使用下表指定的 Bearer 凭据，拒绝浏览器 Origin |
| 8731 TCP | `ws://127.0.0.1:8731/swp` | `swp.0.1.json` 和一次性票据 |
| 8732 UDP | QUIC JSON | `swp-interaction/0.4-json1`，验证证书和一次性票据 |
| 8733 UDP | QUIC Protobuf | `swp-interaction/0.4-pb1`，验证证书和一次性票据 |

节点使用 Gateway 的公开装配接口，内置三个独立的 Hub。无需另启 `managed.toml`。QUIC 的公开证书为数据库同级 `tls/localhost.crt`，客户端只需证书，私钥保留在服务端。

## 3　登记和授权

使用 [DirectoryClient](../../src/star_gateway/directory/client.py) 或 HTTP。路径统一加 `/directory/v1`，请求体使用 JSON，`{id}` 是登记时返回的 `subject_id`。

| 方法和路径 | 凭据 | 请求与响应 |
|---|---|---|
| POST `/characters` | 管理员 | `{"owner_id":"crew","name":"云杉","scopes":["scene","walk","use"]}` → 主体、权限上限，初始 `generation=0` |
| GET `/characters/{id}` | 管理员 | 公开名片、归属、上限、现有权限、控制代次、授权版本和状态，不返回密钥 |
| PUT `/characters/{id}/controller` | 管理员 | `{"owner_id":"crew","generation":0,"scopes":["scene","walk"]}` → 更新后的授权和仅返回一次的 `controller_token` |
| POST `/characters/{id}/revoke` | 管理员 | `{"generation":1}` → 废止授权并断开旧连接 |
| POST `/sessions` | 控制凭据 | `{"binding":"pb1"}` → `peer_id`、单次 `token`、端点、服务名、到期时间和 Profile 版本。也可选 `ws` 或 `json1` |

管理方负责核实运营方。`owner_id` 是受信登记引用，不具备登录能力。`scene` 为必选权限，允许本人入场和感知。`walk` 和 `use` 分别允许移动和使用物品或设施。每次签发的权限不得超出登记上限，具体行为仍由 World 裁决。

**替换程序**　受信启动器可以在原连接离线后直接换票。立即接管、旧启动器不再受信或权限发生变化时，管理员查询最新 `generation`，向同一主体再次 PUT。版本递增，旧凭据、旧票据和旧控制权一起失效。收到 409 时先确认最新状态，避免盲目覆盖其他管理者的操作。更换运营方需新登记。

**错误和恢复**　400 参数错误，401 凭据无效，403 归属、权限或来源不允许，404 主体不存在，409 控制实例占用或版本过旧，429 连接容量已满。丢失控制凭据需要管理员重新签发。未使用的票据最多保留 30 秒。失联需要等 Gateway 检测到断开、租期到期或管理员明确接管。

## 4　让外部程序接入

启动器仅将换票返回的 JSON 通过标准输入交给 Agent，子进程环境不要继承管理令牌或控制凭据。示例支持 `--ca 公共证书路径`、`--gather` 采集和 `--stay` 定期续租。完整调用可看[启动器与重启验证](../../../../examples/verify_directory.py)。

1. 按 `endpoint`、`peer_id` 和 `token` 做标准 SWP 认证。使用 `services` 返回的地址发现能力。客户端不能在业务请求里声明自己代表哪个主体。
2. 向目录调用 `ac.attach`，版本为字符串 `"1"`，输入 `{"profile":"1","modules":["scene"],"required":["scene"]}`。结果含 `subject_id, name, epoch, scopes, enabled, missing, renew_at, expires_at`。必需模块缺失会拒绝激活。
3. QUIC 先执行 `system.join`。再向 World 执行 `world.join`，姓名使用核准值。调用 `world.sense` 查看自己的 `self_id`、背包和场内身体。按权限调用 `world.walk`、`world.use`。
4. 在 `renew_at` 调用 `ac.renew`，参数为本次 `{"epoch":1}`。时间均为 Unix 毫秒，默认租期 120 秒，可用 `--ttl` 设为 1 到 3600 秒。每次续期使用新动作编号。同一次请求丢回执才用原编号和原内容重放。
5. 正常离场时 QUIC 执行 `system.leave`，随后调用 `ac.detach` 并关闭连接。断线后重新换票和激活。重连后先读取当前状态，不盲目重做采集等有副作用的动作。

## 5　覆盖范围

[授权与隔离测试](../../../../tests/test_directory.py) · [独立进程测试](../../../../tests/test_directory_restart.py)

```sh
uv run --frozen python -m pytest -q -rs tests/test_directory.py tests/test_directory_restart.py
```

这是本机单节点服务，使用独立的 Star Game 岛屿和已有游戏规则。此独立节点只发布 `scene`。另行启用的星港使用自己的目录和存档，不合并数据库。
