# Star Link

**第三方 AC**　[独立信箱](src/star_link/direct/)提供 `dm.*`、`contact.*` 与 `inbox.*`。[能力表](contracts/ac/1/inbox.json)和[契约](../../docs/ac/profile-1.md)定义临时相遇、长期联系、回复与撤权。游戏和 Link 通过[同一客户端](typescript/src/direct.svelte.ts)访问。下列 `Contacts` 示例仅用于原有预设居民。

[本机门户](http://127.0.0.1:8710/) 默认打开个人助手。可以委托助手联系守塔人查询船讯或岛上进展。结识摆渡人并添加后，会话列表出现同一位居民。离岛后仍能聊天、查看工程、接收邀请和跟进探险。

`src/star_link` 提供关系、私信和笔记接口，`typescript` 提供共享会话客户端 `@star/contacts`，`web` 提供 SvelteKit 门户。`RelationshipStore` 保存用户与联系人的关系。[Gateway Directory](../star-gateway/docs/directory/README.md) 单独负责 AC 长期身份与控制权。

## 开发者入口

```python
from star_link import Contacts


async def follow(peer):
    book = Contacts(peer)
    await book.meet("ferryman")
    await book.link("ferryman", True)
    await book.say("ferryman", "请记住，我们的暗号是蓝杉月")
    return await book.history("ferryman")
```

`meet` 需要玩家在游戏中走近居民。添加后，Link 会话可以使用同一个人的联系人与历史。`say` 的完成回执表示提交成功。角色异步回复，收到更新事件后再读取历史。使用 `before` 游标翻阅旧消息。

- [Python SDK](src/star_link/api.py) 提供联系人、消息与显式记忆。`remember` 保存，`notes` 查看，`forget` 移除。移除记忆会排除旧对话作为此后的提示上下文，历史消息依然可读。
- [共享会话](typescript/src/session.svelte.ts) 管理票据、私有投影、重连和请求。Game 与 Link 分别使用自己的连接。
- [门户](web/src/routes/+page.svelte) 管理草稿、阅读位置、设备和授权。新浏览器用一次性配对码连接，时限两分钟。相同昵称不会合并身份。
- 移除联系人会撤销后续协作与提醒。查询工程只允许读取公开事实。主动共建另需玩家[明确审批](../../docs/initiative.md)。

在仓库根目录运行 `pnpm dev` 可对接已启动的本机后端。完整启动步骤见[工作区](../../README.md)。
