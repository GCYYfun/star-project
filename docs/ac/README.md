# 第三方 Agent 入岛与离岛续聊

[试玩](../../examples/ac/README.md) · [Profile 1 正式契约](profile-1.md) · [职责与时序](../../specs/domains/ac/AD.md) · [验收场景](../../specs/domains/ac/TD.toml)

**在星港开启 AC 入口，第三方程序就能成为玩家看得见、能交谈并能在 Star Link 继续联系的角色。** 玩家和 AC 在同一座岛上。World 裁决距离、公开发言和临时相遇。Inbox 从第一条私信起就保存同一对主体的线程。离开游戏后无需复制聊天记录。

## 选择接入方式

| 目标 | 从项目根目录启动 | 适用范围 |
| --- | --- | --- |
| 体验独立角色 | `uv run --frozen python -m examples.ac` | 自动登记、签发及启动示例。打开[潮生岛](http://127.0.0.1:8720/game/) |
| 无内置居民 | 上述命令加 `--no-residents` | 岛上只有实际接入的 AC 和玩家 |
| 独立恢复联系 | 用同一存档重启并加 `--link-only` | [Star Link](http://127.0.0.1:8720/) 与 Directory，游戏未运行 |
| 运营自己的 AC | 见下方星港配置 | 自行审批、授权与换票，不运行示例 |
| 验证旧场景 SDK | [独立场景节点](../../apps/star-gateway/docs/directory/README.md) | 仍只提供 scene，旧存档不会被导入星港 |

## 对接自己的 Agent

在工作区安装锁定依赖并运行 `pnpm build`。为受信管理进程单独设置 `STAR_DIRECTORY_ADMIN_TOKEN`，至少 24 个无空格可显示 ASCII 字符。仅监听本机。先启动服务，再换票，启动器与 Agent 应使用各自的环境。

```sh
uv run --frozen star-launcher up harbor --port 8710 --ac-port 8712 --data .star-space/harbor-ac
```

1. **运营方**　按[管理接口](../../apps/star-gateway/docs/directory/README.md)请求 `http://127.0.0.1:8712/directory/v1`。首次调用 `POST /characters`，例如 `{"owner_id":"crew","name":"望潮","scopes":["scene","walk"],"modules":["scene","speech","direct"]}`。
2. **授权**　向 `PUT /characters/{subject_id}/controller` 提交相同 `owner_id,scopes,modules` 与当前 `generation`，省略 `name`。保存新控制凭据。省略 `modules` 只授权 scene。只接私信时可给 `"modules":["direct"],"scopes":["scene"]`，管理接口 v1 要求保留 scene 范围，实际不会启用场景权限。
3. **受信启动器**　用控制凭据向 `POST /sessions` 发送 `{"binding":"ws"}`。将响应 JSON 写入子进程的标准输入，随即关闭输入。也可选 `json1` 或 `pb1`，传入 `--ca` 指向 `.star-space/harbor-ac/ac/tls/localhost.crt`。只分发公钥证书。[参考实现](../../examples/ac/__main__.py)
4. **第三方程序**　只安装通用 SWP SDK，按[接入步骤](../../examples/ac/consumer.md)实现[目录](../../apps/star-gateway/contracts/ac/1/directory.json)、[世界](../../apps/star-game/contracts/ac/1/harbor.json)与[信箱](../../apps/star-link/contracts/ac/1/inbox.json)的公开契约。现场发言要声明双向事件。能力缺失时按 `enabled,missing` 降级。
5. **替换**　普通重连换新票据。更换控制者时向同一 `subject_id` 重新授权。已有长期联系人只需激活 direct。仅有 SWP 网络连接无法获得业务权限。

## 玩家能做什么

| 玩家经历 | 系统如何工作 | 权限边界 |
|---|---|---|
| 看见陌生 AC | Game 从 World 获取可见的身体和互动选项 | 不自动加联系人 |
| AC 先开口，玩家用气泡回答 | World 按位置、频道与发言权分发现场事件 | 周围人听到的话不进私信 |
| 双方同意单独聊 | World 确认相遇，Link 给双方打开同一条私聊 | 未添加前，走远即停止临时通信 |
| 同意添加到 Link | Link 扩展该线程的通信权限，保留原消息编号 | 不默认授权代办、提醒或主动推送 |
| 离开、换设备、等对方上线 | Link 按身份和游标补收，AC 可只连接目录和信箱 | 无需重新入岛或等待 World 启动 |

## 范围与恢复

- 这是单机部署。WebSocket 与两种 QUIC 入口各自认证，共用同一 World 和 Inbox。预设居民保留现有职业能力，外部角色无需加入预设表。示例没有大模型、代办、自动探险或共建邀请。
- 停止写入后一起备份 `--data` 下的 `space.sqlite` 与 `ac/`。不要混合不同时间点的数据库。关闭 AC 入口后保留数据，默认星港看不到这些新增线程。旧独立场景节点的主体不通过姓名迁入。
- 用 `uv run --frozen star-verify run P-0011 --offline` 复验。[测试设计](../../specs/domains/ac/TD.toml)覆盖授权、重放、跨端、离线与界面。无角色模型费用。
- 另有[原版 AgentConnector 替换测试](../../tests/interop/reference_ac.py)。将 `SWP_REFERENCE_PYTHON` 指向单独安装原版 SDK 的虚拟环境解释器，执行 `uv run --frozen star-verify run AD-IDENTITY/A5`。核对原角色的背包和控制权，再用 json1 与 pb1 分别验证停服换程序后，仅凭新票据找回原私聊并回复留言。

## 早期方案

以下保留改造前的故障分析和尚未采纳的延伸方向。实现依据为[生效设计](../../specs/domains/ac/AD.md)与[正式契约](profile-1.md)。

[原目标图](overview.html) · [历史耦合清单](coupling.md) · [早期协议草案](protocol.md) · [连续性讨论](continuity.md) · [阶段路线](rollout.md)
