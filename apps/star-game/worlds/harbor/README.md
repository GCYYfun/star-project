# 星港世界

[外部 AC 同岛部署](../../../../docs/ac/README.md)使用 `--ac-port` 启用。加 `--no-residents` 可关闭所有预设居民，`--link-only` 只恢复信箱与目录。两者均不启动模型 HTTP 服务。

从仓库根目录执行 `uv run --frozen star-launcher up harbor`。首次运行前按[工作区说明](../../../../README.md)构建两个网页。只运行离线演示可用 `uv run --frozen star-launcher demo`。

| 文件 | 用途 |
|---|---|
| [world.toml](star_harbor/world.toml) | 两位常驻角色的公开名片、码头位置和新建身体的出生点 |
| [characters](star_harbor/characters) | 角色目标、偏好与行为配置，角色标识需与预设一致 |
| [policy.py](star_harbor/policy.py) | 供评测复用的居民策略输入和观察接口 |
| [society.py](star_harbor/society.py) | 装配世界、居民、个人助手、私信和存档 |
| [service.py](star_harbor/service.py) | 管理本地网络、模型与客户端资源的生命周期 |

`star-game[harbor]` 启用完整部署，依赖 Game、Gateway、Link、Agent、Model 和 SWP 的公开接口。当前剧情仍绑定 `keeper`、`ferryman` 两个岗位。修改出生点后可用 `--data` 指定新的存档目录做验证，已有身体沿用原来的位置。外部 AC 使用[独立节点](../../../star-gateway/docs/directory/README.md)进行身份与接管测试。
