import { startLiveChat } from '../live/server.mjs';

// Exercise the real Star Model adapter with an in-process loopback SSE peer.
const server = await startLiveChat({
  port: 0,
  modelScript: '../../tests/interop/aui_chat_responses.py',
  onTiming: (timing) => process.connected && process.send(timing)
});
process.send('http://127.0.0.1:' + server.httpServer.address().port);
process.on('disconnect', async () => {
  await server.close();
});
