// Mount the same development bridge with a controlled Responses endpoint.
import { createServer, preview } from 'vite';
import { chatSettings, mountChat } from '../live/http.mjs';

function configure(server) {
  mountChat(
    server,
    chatSettings({
      modelScript: '../../tests/interop/aui_chat_responses.py',
      onTiming: (timing) => process.connected && process.send(timing)
    })
  );
}
const plugins = [
  {
    name: 'aui-live-chat',
    enforce: 'pre',
    configureServer: configure,
    configurePreviewServer: configure
  }
];
const server = await createServer({
  plugins,
  cacheDir: '.svelte-kit/test-chat-vite',
  server: { host: '127.0.0.1', port: 0, hmr: false },
  logLevel: 'error'
});
await server.listen();
const built = await preview({ plugins, preview: { host: '127.0.0.1', port: 0 } });
const address = (site) => 'http://127.0.0.1:' + site.httpServer.address().port;
process.send({ dev: address(server), preview: address(built) });
process.on('disconnect', async () => {
  await Promise.all([server.close(), built.close()]);
});
