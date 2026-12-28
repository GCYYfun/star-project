# @star/swp

浏览器与支持原生 WebSocket 的 Node 客户端使用 SWP WebSocket 0.1。构建时将同一份[消息 Schema](../src/star_world_protocol/swp.schema.json)与 SDK 一起打包。

```ts
import { Connection } from '@star/swp';

const res = await fetch('/api/session', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ channel: 'game', scene: true })
});
if (!res.ok) throw new Error('会话不可用');
const admission = await res.json();
const url = new URL('/swp', location.href);
url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
const peer = await Connection.connect(url.href, admission, (event) => {
  if (event.name === 'world.scene') console.log(event.data.now);
});
try {
  const result = await peer.call('world', 'world.look', '1', '观察岛屿', {});
  console.log(result.status);
} finally {
  peer.close();
}
```

`/api/session` 属于星港部署。其他项目只需提供自己的 `Admission`。可同时注册工具与接收契约，每次调用依照发现的版本校验输入和结果。需要指定动作编号与接收进度时，在 `call` 最后传入 `{actionId, onUpdate}`。

连接关闭时，尚未确认的调用会报告未知结果。订阅恢复和身份续期由宿主控制。星港示例见[会话管理](../../../apps/star-link/typescript/src/session.svelte.ts)。QUIC 应用请使用 Python SDK。
