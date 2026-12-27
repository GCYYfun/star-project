import { startLiveChat } from '../live/server.mjs';

// The parent provides only a private test bin and a controlled model process.
const direct = process.env.AUI_TEST_RESPONSES === '1';
const server = await startLiveChat({
  port: 0,
  model: 'aui-offline-test',
  provider: direct ? 'responses' : 'codex',
  textFirst: process.env.AUI_TEST_TEXT_FIRST === '1',
  modelScript: direct ? '../../tests/interop/aui_chat_responses.py' : undefined,
  prewarm: process.env.AUI_CHAT_PREWARM !== '0',
  onTiming: (timing) => process.connected && process.send(timing)
});
process.send('http://127.0.0.1:' + server.httpServer.address().port);
process.on('disconnect', async () => {
  await server.close();
});
