// Separate process so Kit can resolve its working directory independently of node:test.
import { createServer, preview } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

const options = { host: '127.0.0.1', port: 0 };
// The component and attachment suite must never issue a real model request.
process.env.AUI_CHAT_OFFLINE = '1';
const site = await preview({ preview: options });
const consumer = await createServer({
  configFile: false,
  // Exercise the preview hosts against the packaged task reducer.
  resolve: { alias: { '#lib': 'aui' } },
  cacheDir: '.svelte-kit/consumer-vite',
  plugins: [svelte({ configFile: false })],
  server: { ...options, hmr: false },
  optimizeDeps: { noDiscovery: true },
  appType: 'custom'
});
await consumer.listen();
const { default: Consumer } = await consumer.ssrLoadModule('/tests/Consumer.svelte');
const { render } = await consumer.ssrLoadModule('svelte/server');
const { body } = await render(Consumer);
const { default: InteractiveConsumer } = await consumer.ssrLoadModule(
  '/tests/InteractiveConsumer.svelte'
);
const interactive = await render(InteractiveConsumer);
consumer.middlewares.use('/interactive', (_, res) => {
  res.setHeader('content-type', 'text/html');
  res.end(`<!doctype html><meta charset="utf-8"><main>${interactive.body}</main>
    <script type="module" src="/tests/mount-interactive.js"></script>`);
});
consumer.middlewares.use('/example', (_, res) => {
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.end(`<!doctype html><main>${body}</main>
    <script type="module" src="/tests/mount.js"></script>`);
});
const url = (server) => 'http://127.0.0.1:' + server.httpServer.address().port;
process.send({
  site: url(site),
  consumer: url(consumer) + '/example',
  interactive: url(consumer) + '/interactive'
});
process.on('disconnect', async () => {
  await consumer.close();
  await site.close();
});
