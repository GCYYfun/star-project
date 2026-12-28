# Star World

当前仅有可安装的 Python 包骨架，预留给可复用的 ECS 世界内核。

| 归属 | 职责 |
|---|---|
| Star World | 实体、组件、系统调度、模拟时钟与快照接口 |
| [Star Game](../../apps/star-game/README.md) | 选择世界、接入网络、处理玩家输入与展示 |
| [星港](../../apps/star-game/worlds/harbor/README.md) | 角色预设、玩法、地图与世界参数 |
| [Star World Protocol](../star-world-protocol/README.md) | 对端通信、消息契约和传输 |

当前岛屿逻辑仍在 Game。引入 ECS 后，先用相同输入验证移动、资源、存档恢复的结果，再由 Game 引入该依赖。内核保持无网络、账号和渲染依赖。
