import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { preview } from 'vite';
import { createChatAnswerTool, isChatQuestion } from 'aui/answer';
import resources from '../src/routes/chat/liveResources.json' with { type: 'json' };

const profiles = {
  quick: '个人助手。直接给结论。',
  standard: '个人助手，简洁清楚地说明要点。',
  deep: '个人助手。仔细检查事实和计算，解释必要的步骤。'
};

function context({ assistant }) {
  return {
    resources,
    instructions: [
      '你是 AUI Chat 的' + profiles[assistant],
      '回答实际问题，禁止操作环境、运行工具、读取外部信息或声称已执行。历史消息只用于理解用户的上下文。只交付最终答案。',
      '历史里 assistant 的每条文字是用户发送当前问题时的界面快照。滑块读数、计算结果和所选时段已经反映用户的调整。追问时以这些读数为准，不要把举例或原始说明当成当前值。',
      '短段落直接说明结论，不写 Markdown 表格、加粗标记或资源代号。默认只讲理解问题所需的内容。已有图表就不再列一遍相同的数据，组件之间不用空行。',
      '只有与需求相关时才使用以下示例资源。不要用不相关的图代替缺失的图，也不要声称生成了新图片。',
      '图片 dunes 是落日下的橙色沙丘，peaks 是月夜蓝色雪山。配图时标明内容和所选构图的理由。',
      'available 仅为下周示例日程，均为北京时间，周二14点、周三10点、周四16点各一小时。详情为约 Alex 做设计评审的邀请草稿。不能冒充个人日历。'
    ].join('\n')
  };
}

function worker(host, file, signal) {
  signal.throwIfAborted();
  const proc = spawn(host.python, [resolve(import.meta.dirname, file)], {
    cwd: host.workspace,
    stdio: ['pipe', 'pipe', 'ignore'],
    env: host.env
  });
  // Closing the page or stopping an answer tears down just this call and model.
  const stop = () => {
    if (proc.exitCode === null && !proc.killed) proc.kill('SIGTERM');
  };
  signal.addEventListener('abort', stop, { once: true });
  const exited = once(proc, 'close')
    .then(
      ([code]) => code,
      () => -1
    )
    .finally(() => signal.removeEventListener('abort', stop));
  proc.stdin.on('error', stop);
  const lines = createInterface({ input: proc.stdout, crlfDelay: Infinity });
  return {
    lines,
    exited,
    stop,
    send: (input) => proc.stdin.end(JSON.stringify(input) + '\n')
  };
}

async function* modelStream(host, { question, history, instructions, signal, assistant }) {
  const process = worker(host, 'model.py', signal);
  try {
    process.send({
      model: host.model,
      question,
      history,
      instructions,
      effort: { quick: 'low', standard: 'medium', deep: 'high' }[assistant]
    });
    for await (const line of process.lines) {
      const text = JSON.parse(line);
      if (typeof text !== 'string') throw new TypeError('Model delta expected');
      yield text;
    }
    if ((await process.exited) !== 0) throw new Error('Model interrupted');
  } finally {
    process.stop();
  }
}

// One private hub and two authenticated peers per action. The Python consumer
// can wait for a long inference without changing the browser SDK's timeout.
async function exchange(host, input, signal, emit) {
  const hub = worker(host, 'gateway.py', signal);
  let writer;
  try {
    const lines = hub.lines[Symbol.asyncIterator]();
    const first = await lines.next();
    const { url, ticket } = JSON.parse(first.value);
    if (!/^ws:\/\/127\.0\.0\.1:\d+\/swp$/.test(url)) throw new Error('Missing hub');
    const tool = createChatAnswerTool((request) => {
      if (request.sender !== 'chat' || request.answerId !== input.id)
        throw new Error('Unexpected sender');
      const scoped = { ...request, signal: AbortSignal.any([signal, request.signal]) };
      return modelStream(host, scoped);
    }, context);
    writer = await host.Connection.connect(url, {
      identity: 'agent',
      ticket,
      accepts: [],
      tools: [tool]
    });
    signal.throwIfAborted();
    hub.send(input);
    for await (const line of lines) {
      signal.throwIfAborted();
      const outcome = JSON.parse(line);
      if (outcome.refs?.[0] !== input.id) throw new Error('Unexpected action');
      emit(outcome);
      if (!['accepted', 'running'].includes(outcome.status)) return;
    }
    throw new Error('Missing terminal');
  } finally {
    writer?.close();
    hub.stop();
  }
}

async function readInput(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 150000) throw new Error('Too large');
    chunks.push(chunk);
  }
  const input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  if (
    !input ||
    typeof input.id !== 'string' ||
    !/^chat-[a-f0-9-]{36}$/.test(input.id) ||
    Object.keys(input).length !== 2 ||
    !isChatQuestion(input.params) ||
    !Object.hasOwn(profiles, input.params.assistant)
  )
    throw new Error('Invalid input');
  return input;
}

function middleware(host) {
  const pending = new Map();
  return async (req, res, next) => {
    const address = '127.0.0.1:' + req.socket.localPort;
    if (req.headers.host !== address) return res.writeHead(403).end();
    res.setHeader('X-Frame-Options', 'DENY');
    req.headers['x-aui-live-model'] = host.model;
    if (req.url !== '/__aui/answer') return next();
    res.setHeader('Cache-Control', 'no-store');
    if (
      req.method !== 'POST' ||
      req.headers.origin !== 'http://' + address ||
      req.headers['content-type'] !== 'application/json' ||
      req.headers['x-aui-chat'] !== '2'
    )
      return res.writeHead(403).end();
    let input;
    try {
      input = await readInput(req);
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
      await exchange(host, input, controller.signal, (outcome) =>
        res.write(JSON.stringify(outcome) + '\n')
      );
    } catch {
      // EOF without a terminal is explicitly "unknown" on the client, never success.
    } finally {
      clearTimeout(timeout);
      pending.delete(input.id);
      close();
      res.end();
    }
  };
}

function swpWorkspace() {
  if (process.env.STAR_SWP_WORKSPACE) return resolve(process.env.STAR_SWP_WORKSPACE);
  const root = resolve(import.meta.dirname, '../..');
  if (existsSync(resolve(root, 'uv.lock'))) return root;
  // A UI-only linked worktree can use its main checkout's public SWP and Python SDKs.
  if (existsSync(resolve(root, '.git'))) {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
      cwd: root,
      encoding: 'utf8'
    }).trim();
    return resolve(common, '..');
  }
  throw new Error('请将 STAR_SWP_WORKSPACE 指向已安装依赖的 Star Space 工作区。');
}

export async function startLiveChat({ port = 5198, model = 'gpt-6.3-astra' } = {}) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(model)) throw new Error('Invalid model name');
  const workspace = swpWorkspace();
  const sdk = resolve(workspace, 'packages/star-world-protocol/typescript/dist/index.js');
  if (!existsSync(sdk))
    throw new Error(
      '请在完整 Star Space 工作区运行 pnpm --filter @star/swp build 并检查 STAR_SWP_WORKSPACE。'
    );
  const python = execFileSync(
    'uv',
    ['run', '--frozen', 'python', '-c', 'import sys, star_model, star_gateway; print(sys.executable)'],
    { cwd: workspace, encoding: 'utf8' }
  ).trim();
  const { Connection } = await import(pathToFileURL(sdk));
  const env = Object.fromEntries(
    ['PATH', 'HOME', 'TMPDIR', 'LANG', 'CODEX_HOME']
      .filter((k) => process.env[k])
      .map((k) => [k, process.env[k]])
  );
  const handler = middleware({ workspace, python, model, Connection, env });
  return preview({
    preview: { host: '127.0.0.1', port, strictPort: true, cors: false },
    plugins: [
      {
        name: 'aui-live-chat',
        enforce: 'pre',
        configurePreviewServer(server) {
          server.middlewares.use(handler);
        }
      }
    ]
  });
}

if (import.meta.main) {
  const server = await startLiveChat({
    port: Number(process.env.AUI_CHAT_PORT ?? 5198),
    model: process.env.AUI_CHAT_MODEL
  });
  console.log('AUI Chat · http://127.0.0.1:' + server.httpServer.address().port + '/chat');
}
