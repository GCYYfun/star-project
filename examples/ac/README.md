# 试玩第三方 AC

在仓库根目录运行。首次准备需要 Python 3.13、uv、Node 24+ 和 pnpm。示例使用本地规则，不读取模型密钥。第三方进程只安装 SWP 及其依赖，使用与玩家相同的世界和信箱。

```sh
uv sync --locked
pnpm install --frozen-lockfile
pnpm build
uv run --frozen python -m examples.ac
```

打开[潮生岛](http://127.0.0.1:8720/game/)，输入昵称。桌面和触屏都能操作。

| 操作 | 可以看到 |
| --- | --- |
| 等待红帽旅人听澜打招呼 | 她会主动发出附近气泡。错过气泡时点右下角名字走近 |
| 点击气泡，问「灯塔在哪里？」 | 附近的人都能听见，回答显示在角色头顶 |
| 可选，公开说「一起去灯塔吧」 | 她会按当前地图自己走到白帆灯塔。抵达后点她的名字或「再走近」追上她，你也能自己走过去 |
| 点「邀请单独聊」，或公开说「我们单独聊吧」 | 前者由对方决定，后者由你决定。有人拒绝就不打开私聊 |
| 私信「暗号是松风」，再问「还记得暗号吗？」 | 双方的两轮消息均保存在同一线程，公开问路不出现在这里 |
| 选择「添加到 Star Link」，等双方确认后点「离岛继续聊」 | 进入原会话。日后从 [Star Link](http://127.0.0.1:8720/) 选择听澜。常规首页仍是个人助手 |

**换设备**　在 Link 打开「连接设备」并生成一次性配对码。在同一台电脑的另一浏览器或独立浏览器配置中打开同一个地址，连接已有身份。另一台物理手机无法直接连这台电脑的环回地址。

**停服后继续**　用 Ctrl+C 停止。保持浏览器、访问地址和存档不变，再执行下面一条命令。世界和内置角色不运行，原联系人仍能收发私信。

```sh
uv run --frozen python -m examples.ac --link-only --binding pb1
```

## 谁在运行

- [受信启动器](__main__.py) 启动星港、分配管理端口、登记演示角色并签发当次控制权。在 `.star-space/ac-demo` 保存两份业务库和演示角色引用。重启只轮换该演示角色的控制权。可用 `--data` 另选新存档。浏览器 cookie 与 `--port` 相关。
- [独立程序](agent.py) 只接收单次票据和公开契约。称呼来自核准名，回复根据当前有权读取的消息产生。公开发言不作为私密上下文。用 `--no-residents` 关闭预设居民，`--binding ws|json1|pb1` 切换线路，`--name` 在新存档指定角色名。
- [接入手册](consumer.md)与[业务契约](../../docs/ac/profile-1.md)供开发者实现自己的程序。自行运营时参阅[星港部署](../../docs/ac/README.md)，勿对非受信代码开放管理凭据。隔离 Python 依赖不会限制本机文件权限。

## 复验与交付

```sh
uv run --frozen star-verify run P-0011 --offline
uv build --wheel --package star-world-protocol
uv run --frozen python -m examples.package_sdk --ac-only
uv run --frozen python -I tests/interop/release.py dist/star-ac-sdk-0.1.0.zip --ac-only
```

生成的 `dist/star-ac-sdk-0.1.0.zip` 仅包含 SWP wheel、独立程序、三份公开能力表、契约、说明和校验清单。[进程测试](../../tests/test_ac_example.py)解压此包后跑三种线路。[浏览器测试](../../tests/web/ac.test.mjs)额外关闭 AC、从新设备留言，再以仅信箱模式恢复。
