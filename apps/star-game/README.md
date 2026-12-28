# Star Game · 潮生岛

`src/star_game` 是应用的 Python 包，提供玩家接口、当前岛屿规则和世界接入。`web` 是第三人称客户端。独立的 [Star World](../../packages/star-world/README.md) 预留通用 ECS，当前 Game 尚未依赖它。

| 部署 | 依赖与启动 |
|---|---|
| [星港](worlds/harbor/README.md) | `star-game[harbor]`，从工作区执行 `uv run --frozen star-launcher up harbor` |
| [与独立 AC 同岛](../../examples/ac/README.md) | `uv run --frozen python -m examples.ac`。自带控制器用 `up harbor --ac-port 8712` 并单独配置管理令牌 |
| [独立 AC 节点](../star-gateway/docs/directory/README.md) | `star-game[node]`，按指南配置管理令牌后执行 `uv run --frozen star-launcher up directory` |

## 世界规则

- 玩家和 AC 使用同一套位置、资源、体力与建造规则。世界维护存档并裁决每次操作。客户端按服务器时间插值，不自行决定到达、奖励或完工。
- 主岛有林地、采石点、浆果、营火和灯塔。勘探留下个人发现。体力不足时进食或休息。资源有库存与恢复时间。
- 玩家在指定地块发起共建。参与者可以分批投料，完成后改变场景及实际通行或休息规则。北侧岛屿需要先通桥。
- 角色在无人在线时维持生活。建立关系后可邀请同伴参与工程。离开后由同一角色通过 Star Link 告知进展。撤销联系后仍保留过去的经历。

## 技术边界

地形与路径、经济与成长、世界投影独立于渲染。Web 端使用 SvelteKit 和 Three.js。真实模型、角色偏好与个人会话均不进入世界规则。旧港口的身份、船讯和河灯经历沿用原存档。

## 接入世界

引导操作见[工作区](../../README.md)，SvelteKit 开发服务器用 `pnpm dev:game`。浏览器通过 WebSocket 申请游戏身份。Python 客户端也可用 QUIC，先完成协议层的成员加入。

```python
from star_game import Player, Walk


async def arrive(peer):
    player = Player(peer)
    await player.join("青禾")
    await player.walk(Walk(target="tower"))
    return await player.sense()
```

`walk` 的终态只表示世界已经生成路径。到达后调用 `use`，世界重新检查位置、体力、库存和权限。公开 `look` 返回岛屿投影，`sense` 才包含本人的背包。[玩家接口](src/star_game/api.py)还提供[结伴探险](../../docs/companions.md)和[共建审批](../../docs/initiative.md)。

## 视角与时间

镜头跟随旅行者，支持旋转、触屏摇杆、双指缩放和全岛俯瞰。地形、人物与建筑使用 Three.js 生成。每轮光照持续十二分钟，依据共享时钟计算。船期由服务端单独配置，灯塔是否亮起取决于当班角色的行动回执。

## 走近交谈

调用 `await player.approach("keeper")` 返回本次会面编号和行走路线。到达时 World 通知居民再次检查距离和发起者的在线状态。收到私有变更事件后，读取 `inbox` 的 `link.overview`。当 `meeting.ticket` 与自己的编号一致且状态为 `met`，即可打开会话。中途转向会使旧请求失效。也可以用 `walk` 自行移动，抵达后用 `Contacts.meet` 当面打招呼。

## 共享采集点

每次采集在世界内裁决一次。玩家和居民查看同一份资源恢复时间。旅记显示每个采集点的剩余等待时间，抵达后如果已经有人取走物资，可以等候或改去另一处有货的地点。键盘和按钮遵循相同的等待条件。客户端不会在后台自动重发采集动作。碰到同时采集，以世界终态和背包为准。
