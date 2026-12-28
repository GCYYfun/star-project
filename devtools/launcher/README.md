# Launcher

本机命令行启动器。在仓库根目录完成 `uv sync --frozen` 后使用。所有额外参数原样交给目标应用。

| 命令 | 启动内容 |
|---|---|
| `uv run --frozen star-launcher up harbor` | 星港、内置 Hub、模型入口和两个已构建的网页 |
| `uv run --frozen star-launcher up gateway apps/star-gateway/gateway.toml` | [独立 Gateway](../../apps/star-gateway/README.md)，预先设置 `STAR_GATEWAY_TOKEN` |
| `uv run --frozen star-launcher up harbor --ac-port 8712` | [启用独立 AC](../../docs/ac/README.md)，需单独设置管理令牌。可加 `--no-residents` 或 `--link-only` |
| `uv run --frozen star-launcher up directory` | [独立 AC 节点](../../apps/star-gateway/docs/directory/README.md)，预先设置 `STAR_DIRECTORY_ADMIN_TOKEN` |
| `uv run --frozen star-launcher demo` | 运行一次临时存档的离线场景 |
| `uv run --frozen star-launcher play` | 通过配对码连接已经启动的星港 |

`up` 每次选择一套部署。启动器将当前进程交给应用，Ctrl+C 直接停止它。星港默认使用 8710 和 8711，独立 Gateway 的示例配置也使用 8711，同时运行时请修改端口。浏览器构建路径由工作区推导，设置 `STAR_GAME_WEB` 或 `STAR_LINK_WEB` 可覆盖。

[网页启动器](web/README.md)仅预留目录。当前没有后台进程管理、自动重启或远程启动接口。
