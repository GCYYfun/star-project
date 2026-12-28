import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function chatSettings({
  model = process.env.AUI_CHAT_MODEL ?? 'gpt-6-luna',
  provider = process.env.AUI_CHAT_PROVIDER ?? 'responses',
  textFirst = process.env.AUI_CHAT_TEXT_FIRST === undefined
    ? model === 'gpt-6-luna'
    : process.env.AUI_CHAT_TEXT_FIRST === '1',
  prewarm = process.env.AUI_CHAT_PREWARM !== '0',
  onTiming = process.env.AUI_CHAT_TIMINGS === '1'
    ? (times) => console.log(JSON.stringify(times))
    : undefined,
  modelScript
} = {}) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(model)) throw new Error('Invalid model name');
  if (provider !== 'responses')
    throw new Error('AUI Chat 只支持 Star Model，请使用 AUI_CHAT_PROVIDER=responses。');
  return {
    model,
    provider,
    modelScript,
    prewarm,
    onTiming,
    textFirst
  };
}

const loopback = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

export function configureChat(server) {
  // chat:live owns its prewarmed backend, including the model selected by the host.
  if (server.config.plugins.some((plugin) => plugin.name === 'aui-live-chat')) return;
  mountChat(server, process.env.AUI_CHAT_OFFLINE === '1' ? null : chatSettings());
}

export function mountChat(server, host, backend) {
  const pending = new Map();
  const dedicated = !!backend;
  let loading;
  let closed = false;
  // Navigation and a fast first submit share initialization. A failed warmup
  // cannot block rendering or prevent an explicit send after configuration.
  async function getBackend() {
    if (backend) return backend;
    if (loading) return loading;
    const entry = pathToFileURL(resolve(server.config.root, 'live/server.mjs')).href;
    loading = import(entry)
      .then(({ createBackend }) => createBackend(host))
      .then((instance) => {
        if (closed) {
          instance.close();
          throw new Error('Chat host closed');
        }
        backend = instance;
        return instance;
      })
      .catch((error) => {
        loading = undefined;
        throw error;
      });
    return loading;
  }
  server.httpServer?.once('close', () => {
    closed = true;
    for (const controller of pending.values()) controller.abort();
    backend?.close();
  });
  server.middlewares.use(async (req, res, next) => {
    // Vite may also serve the component gallery on a LAN. Only an actual
    // loopback socket and a matching local authority can use this bridge.
    const { localAddress, remoteAddress, localPort } = req.socket;
    const address = req.headers.host;
    const allowed =
      (!dedicated || address === '127.0.0.1:' + localPort) &&
      loopback.has(localAddress) &&
      loopback.has(remoteAddress) &&
      ['127.0.0.1', 'localhost', '[::1]'].some((name) => address === name + ':' + localPort);
    const action = req.url === '/__aui/interactive';
    delete req.headers['x-aui-live-model'];
    delete req.headers['x-aui-text-first'];
    if (!host || !allowed) {
      if (action || dedicated) return res.writeHead(403).end();
      return next();
    }
    if (dedicated || action || req.url?.startsWith('/chat')) res.setHeader('X-Frame-Options', 'DENY');
    if (!action && !req.url?.startsWith('/chat')) return next();
    req.headers['x-aui-live-model'] = host.model;
    req.headers['x-aui-text-first'] = host.textFirst ? '1' : '0';
    if (!action) {
      // Only an actual local Chat navigation can warm workers. In particular,
      // neither demo links nor cross-site subresources may trigger preconnect.
      const url = new URL(req.url, 'http://' + address);
      const site = req.headers['sec-fetch-site'];
      const localPage =
        (['/chat', '/chat/'].includes(url.pathname) &&
          req.headers['sec-fetch-dest'] === 'document' &&
          (site === 'none' || site === 'same-origin')) ||
        (url.pathname === '/chat/__data.json' && site === 'same-origin');
      if (
        !dedicated &&
        host.prewarm &&
        req.method === 'GET' &&
        localPage &&
        !url.searchParams.has('demo')
      ) {
        void getBackend()
          .then((instance) => instance.fill())
          .catch(() => {});
      }
      return next();
    }
    res.setHeader('Cache-Control', 'no-store');
    if (
      req.method !== 'POST' ||
      req.headers.origin !== 'http://' + address ||
      req.headers['content-type'] !== 'application/json' ||
      !['2', '3', '4'].includes(req.headers['x-aui-chat'])
    )
      return res.writeHead(403).end();
    const start = performance.now();
    const timing = { now: () => Math.round(performance.now() - start) };
    let bridge;
    try {
      bridge = await getBackend();
    } catch {
      return res.writeHead(503).end();
    }
    timing.backendMs = timing.now();
    if (res.destroyed || closed) return;
    let input;
    try {
      input = await bridge.readInput(req);
    } catch {
      return res.writeHead(400).end();
    }
    if (pending.size >= 4 || pending.has(input.id)) return res.writeHead(429).end();
    const controller = new AbortController();
    const close = () => controller.abort();
    const timeout = setTimeout(close, 105000);
    pending.set(input.id, controller);
    res.on('close', close);
    if (res.destroyed) close();
    res.writeHead(200, {
      'content-type': 'application/x-ndjson; charset=utf-8',
      'x-content-type-options': 'nosniff'
    });
    try {
      await bridge.run(
        input,
        controller.signal,
        (outcome) => res.write(JSON.stringify(outcome) + '\n'),
        timing,
        req.headers['x-aui-chat']
      );
    } catch {
      // EOF without a terminal is explicitly "unknown" on the client, never success.
    } finally {
      clearTimeout(timeout);
      pending.delete(input.id);
      close();
      res.end();
      if (host.onTiming) {
        const { now, ...stages } = timing;
        host.onTiming({ ...stages, endMs: now() });
      }
    }
  });
}
