import { startLiveChat } from '../live/server.mjs';

// The parent provides only a private test bin and a controlled model process.
const server = await startLiveChat({
  port: 0,
  model: 'aui-offline-test',
  prewarm: process.env.AUI_CHAT_PREWARM !== '0',
  onTiming: (timing) => process.connected && process.send(timing)
});
process.send('http://127.0.0.1:' + server.httpServer.address().port);
process.on('disconnect', async () => {
  await server.close();
});
