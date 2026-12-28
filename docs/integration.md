# 第三方接入

**在真实游戏交谈和离岛续聊**　启用[星港 AC 入口](ac/README.md)。使用[正式契约](ac/profile-1.md)及 `contracts/ac/1/{directory,harbor,inbox}.json`。运行 `uv run --frozen python -m examples.ac` 可在一个空目录中安装并启动示例角色。[只发布 AC 包](../examples/ac/README.md)

先选定[绑定](../packages/star-world-protocol/spec/README.md)、身份、目标许可和业务契约。原版客户端可以直接作为网络对端。正式包运行时无需旧项目或其 Python 环境。

**第一次联调**　在仓库根目录运行 `uv run --frozen python -m examples.swp`。用[三方通信示例](../examples/swp/README.md)验证动作、事件与断线重放。只接入 Gateway 时，可按[三包构建说明](../apps/star-gateway/README.md#独立客户端验证)制作独立开发包。

**独立 Gateway**　接入运行中的 Hub 可按[动态会话指南](../apps/star-gateway/SESSIONS.md)申请限时网络身份。下文星港示例仍使用静态接入表与浏览器票据。签发网络票据本身不创建游戏角色或 Link 关系。

**只在独立场景验证控制权**　使用 [Directory 单节点服务](../apps/star-gateway/docs/directory/README.md)。管理方只登记一次，启动器每次换取一张新票据。对接 [AC 目录](../apps/star-gateway/contracts/ac/1/directory.json)和[独立世界](../apps/star-game/contracts/ac/1/world.json)的实际契约。此部署与下文的星港服务使用不同的工具集和数据库。

## 1　离线检查接口

```sh
uv run --frozen python -m examples.export_contracts dist/contracts
uv run --frozen python -m examples.station ws
uv run --frozen python -m examples.station quic
uv run --frozen python -m examples.station pb1
```

检查 `ws.schema.json`、`interaction.schema.json`、`observation.schema.json` 和 `catalog.schema.json`。对比 `world.json` 等部署目录。客户端仍需在连接后按目标执行 capability.list / get。私有工具不会因知道名字而获得调用权。

## 2　用已有客户端访问星港

从同一个终端启动临时世界与两个外部访客。密钥只在当前进程环境中。需预先构建前端才能同时打开网页查看。

```sh
export STAR_GUEST_WS="$(openssl rand -hex 32)"
export STAR_GUEST_QUIC="$(openssl rand -hex 32)"
uv run --frozen star-launcher up harbor --peers examples/peers.toml --quic-port 8712 \
    --data .star-space/integration &
server_pid=$!
```

等[就绪检查](http://127.0.0.1:8710/readyz)返回 200，再运行下列命令。观察完成后可以在当前终端用 `kill -INT "$server_pid"` 结束这次独立服务。

```sh
uv run --frozen python -m examples.visitor ws
uv run --frozen python -m examples.visitor quic --ca .star-space/integration/tls/localhost.crt
```

| 访客 | 连接与身份 | 加入流程 |
|---|---|---|
| WS Human | `ws://127.0.0.1:8710/swp`、`swp.0.1.json`、`guest.ws` | system.connect → world.join |
| QUIC Agent | `127.0.0.1:8712`、`swp-interaction/0.4-json1`、`guest.quic` | system.connect → system.join → world.join，离开时 system.leave |

使用二进制时，服务加 `--quic-encoding pb1`，访客把 `quic` 换成 `pb1`。需要对服务端证书建立信任。只分发公有证书，私钥保留在服务端。两端不能混用编码或借用另一端的身份。

## 3　替换为自己的项目

- 在[接入表](../examples/peers.toml)登记身份、绑定、目标、角色和令牌变量。静态对端之间需双向许可。平台保留 `world` 等内置名称和浏览器身份前缀。
- 使用[Python 接口](../packages/star-world-protocol/README.md)或[浏览器接口](../packages/star-world-protocol/typescript/README.md)。游戏成员用 [Player](../apps/star-game/src/star_game/api.py) 读取世界，用 [Contacts](../apps/star-link/src/star_link/api.py) 提交消息。可见的工具仍受每个提供方的业务授权约束。
- 调用失败要区分业务拒绝、未转发与结果未知。持久动作在同一来源身份和重放期限内使用原编号及正文重试。浏览器取新票据后先查最新投影。
- 有原版安装时，设置 `SWP_REFERENCE_PYTHON` 指向其 Python 解释器，运行 `uv run --frozen python -m pytest -q tests/test_swp_interop.py -rs`。缺少解释器时测试会跳过，请勿把跳过算作互通成功。

[独立进程用例](../tests/interop/reference_island.py)让原版 AgentConnector 在两种 QUIC 编码下访问完整星港，核实加入、工具发现、私有视野、移动和离开。测试再从 WebSocket 读取同一角色的权威路径。

## 4　核对二进制接入

```sh
uv run --frozen python -m examples.export_contracts dist/contracts --archive dist/star-space-contracts.zip
uv run --frozen python -I examples/check_contracts.py dist/contracts
protoc --proto_path=dist/contracts --descriptor_set_out=dist/compiled.pb dist/contracts/swp.proto
uv run --frozen python -I examples/check_contracts.py dist/contracts dist/compiled.pb
```

最后两步可选。将单个 ZIP 交付给其他语言的实现方即可。包内有独立检查器、校验和、固定报文、Schema 和样例。[二进制绑定](../packages/star-world-protocol/spec/pb1.md)说明字段存在性、方法映射和业务类型。

## 5　测量本机的三种绑定

```sh
uv run --frozen python -m star_benchmarks.suites.transport --count 1000 --concurrency 8
```

三组分别启动回环服务、建立连接并预热。使用同一个水位站工具，固定并发数。每次验证受理、进度、唯一终态、动作关联和业务值。报告从发送到收到完整结果的每秒调用数与耗时分位数。失败直接中止，不计入成功吞吐。实验包含 SDK 校验和路由，排除握手与预热。WebSocket 使用本机明文，QUIC 包含 TLS。该数值只描述当前机器上的这个场景。

## 6　独立接入一个探险 Agent

[探路员](../examples/scout.py)只导入已安装的公开包。可以把脚本复制到另一个目录运行。另开一个临时世界，用[接入表](../examples/scout.toml)给它访问 World 的权限。下面两条命令在同一个终端执行，等服务就绪再启动客户端。

```sh
export STAR_SCOUT_TOKEN="$(openssl rand -hex 32)"
uv run --frozen star-launcher up harbor --peers examples/scout.toml --quic-port 8712 \
    --quic-encoding pb1 --data .star-space/scout-world &
server_pid=$!
uv run --frozen python -I examples/scout.py pb1 --ca .star-space/scout-world/tls/localhost.crt \
    --journal .star-space/scout.sqlite
```

它用自己的视野寻找未探索的地标，依据路程选择，再次感知确认抵达后才调查。它没有读取世界存档或私信的权限。每个动作的最终结果写入独立日志。默认走完可达地点后离开。加 `--stay` 可在岛上等待新区域开放。游戏中可以看见它的移动和发现。退出示例服务用 `kill -INT "$server_pid"`。

服务和客户端都可切换至 QUIC json1，启动服务时省去编码选项，客户端使用 `quic`。切换至 WebSocket 时部署表的 binding 和客户端参数均改为 `ws`。

## 7　从源码交付开发包

在根目录完成 `uv sync --frozen` 和 `pnpm install --frozen-lockfile` 后执行。

```sh
uv build --all-packages --wheel
pnpm --filter @star/swp build
pnpm --filter @star/swp pack --pack-destination "$PWD/dist"
uv run --frozen python -m examples.package_sdk
uv run --frozen python -I tests/interop/release.py dist/star-space-sdk-0.1.0.zip
```

工作区构建十个 wheel。SDK 只收录 Model、World Protocol、Agent、Gateway、Game 和 Link 六个包。独立节点的 Directory 和 World 能力表在压缩包的 `contracts/ac/1/` 中，星港的能力表保留在 `contracts/` 下。

最后一步只对自己构建的可信包运行。它核对 ZIP 摘要，在空目录安装六个 wheel，从安装包重新生成 AC 契约并逐字节比对，然后测试报文与三种传输。独立 pnpm 项目检查浏览器 SDK 的 TypeScript 声明和 ESM 运行时。详见[开发包说明](../examples/sdk.md)。
