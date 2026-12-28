import { execFile, execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { parseEnv, promisify } from 'node:util';
import { preview } from 'vite';
import { chatSettings, mountChat } from './http.mjs';
import { chatVersion, programVersion, sceneVersion, hasUIContent } from 'aui/interactive/protocol';
import { createChatInstructions } from 'aui/interactive/prompt';
import { createChatTool, isChatQuestion } from 'aui/interactive/adapters/swp';
import resources from '../src/routes/chat/liveResources.json' with { type: 'json' };

const efforts = { quick: 'low', standard: 'medium', deep: 'high' };

function responsesKey() {
  const file = resolve(import.meta.dirname, '.env.local');
  const key =
    process.env.OPENAI_API_KEY ??
    (existsSync(file) ? parseEnv(readFileSync(file, 'utf8')).OPENAI_API_KEY : undefined);
  if (!key || /\s/.test(key)) throw new Error('请在 aui/live/.env.local 配置 OPENAI_API_KEY。');
  return key;
}

// Only public, turn-independent instructions may be used before the user sends.
function context() {
  return {
    resources,
    instructions: [
      '你是 AUI Chat 的个人助手，简洁清楚地说明要点。',
      '回答实际问题，禁止操作环境、运行工具、读取外部信息或声称已执行。历史消息只用于理解用户的上下文。只交付最终答案。',
      '历史里 assistant 的每条文字是用户发送当前问题时的界面快照。滑块读数、计算结果和所选时段已经反映用户的调整。追问时以这些读数为准，不要把举例或原始说明当成当前值。',
      '短段落直接说明结论，不写 Markdown 表格、加粗标记或资源代号。默认只讲理解问题所需的内容。已有图表就不再列一遍相同的数据，组件之间不用空行。',
      '只有与需求相关时才使用以下示例资源。不要用不相关的图代替缺失的图，也不要声称生成了新图片。',
      '图片 dunes 是落日下的橙色沙丘，peaks 是月夜蓝色雪山。配图时标明内容和所选构图的理由。',
      'available 仅为下周示例日程，均为北京时间，周二14点、周三10点、周四16点各一小时。详情为约 Alex 做设计评审的邀请草稿。不能冒充个人日历。'
    ].join('\n')
  };
}

const authoring = {
  [chatVersion]: createChatInstructions(context()),
  [programVersion]: createChatInstructions(context(), programVersion),
  [sceneVersion]: createChatInstructions(context(), sceneVersion)
};

function worker(host, file) {
  const proc = spawn(host.python, [resolve(import.meta.dirname, file)], {
    cwd: host.workspace,
    stdio: ['pipe', 'pipe', 'ignore'],
    env: host.env
  });
  // Closing the page or stopping an answer tears down just this call and model.
  const stop = () => {
    if (proc.exitCode === null && !proc.killed) proc.kill('SIGTERM');
  };
  const exited = once(proc, 'close').then(
    ([code]) => code,
    () => -1
  );
  proc.stdin.on('error', stop);
  // Subscribe immediately. A failed preparation can close stdout while the
  // other worker is still starting, before the Agent requests any lines.
  const lines = createInterface({ input: proc.stdout, crlfDelay: Infinity })[Symbol.asyncIterator]();
  return {
    lines,
    exited,
    stop,
    prepare: (line) => proc.stdin.write(line + '\n'),
    send: (input) => proc.stdin.end(JSON.stringify(input) + '\n')
  };
}

// One spare pair per local Chat host. No thread, socket or ticket is
// shared across actions, including concurrent submissions and retries.
function prepare(host, version = sceneVersion) {
  const hub = worker(host, 'gateway.py');
  const model = worker(host, host.modelScript);
  model.prepare(
    JSON.stringify({
      model: host.model,
      instructions: authoring[version],
      textFirst: host.textFirst && version !== chatVersion,
      progressive: version === sceneVersion,
      prewarm: host.prewarm
    })
  );
  const warmLink = host.prewarm && version !== chatVersion;
  let writer, active;
  let closed = false;
  function stop() {
    if (closed) return;
    closed = true;
    writer?.close();
    hub.stop();
    model.stop();
  }

  // No user action is bound while this single-use connection warms up.
  const tool = createChatTool(
    (request) => {
      if (
        !active ||
        closed ||
        active.consumed ||
        request.sender !== 'chat' ||
        request.answerId !== active.id
      )
        throw new Error('Unexpected action');
      active.consumed = true;
      const { signal, timing } = active;
      const scoped = { ...request, signal: AbortSignal.any([signal, request.signal]) };
      timing.agentMs = timing.now();
      return modelStream(model, scoped, timing, host, version);
    },
    context,
    version
  );

  async function connect() {
    hub.prepare('');
    const first = await hub.lines.next();
    const { url, ticket } = JSON.parse(first.value);
    if (closed || !/^ws:\/\/127\.0\.0\.1:\d+\/swp$/.test(url)) throw new Error('Missing hub');
    writer = await host.Connection.connect(
      url,
      {
        identity: 'agent',
        ticket,
        accepts: [],
        tools: [tool]
      },
      undefined,
      () => {
        if (!active) stop();
      }
    );
    if (closed) {
      writer.close();
      throw new Error('Hub stopped');
    }
    if (warmLink) {
      hub.prepare(tool.spec.revision);
      const reply = await hub.lines.next();
      if (JSON.parse(reply.value).ready !== tool.spec.revision) throw new Error('Unprepared contract');
    }
    return performance.now();
  }
  const prepared = warmLink ? connect() : undefined;
  // A failed standby must not start a replacement loop or reject unobserved.
  prepared?.catch(stop);
  return {
    hub,
    model,
    stop,
    async send(input, signal, timing) {
      const ready = await (prepared ?? connect());
      signal.throwIfAborted();
      if (closed || active) throw new Error('Unavailable hub');
      if (warmLink) timing.swpReadyForMs = Math.round(performance.now() - ready);
      active = { id: input.id, signal, timing, consumed: false };
      hub.send({ ...input, revision: tool.spec.revision });
    }
  };
}

function standby(host) {
  let spare;
  let closed = false;
  function fill() {
    if (closed || spare || !host.prewarm) return;
    const pair = prepare(host);
    spare = pair;
    // Discard failed standbys without a respawn loop. The next send can start cold.
    Promise.race([pair.hub.exited, pair.model.exited]).then(() => {
      if (spare !== pair) return;
      spare = undefined;
      pair.stop();
    });
  }
  return {
    take(version, timing) {
      // Older clients never borrow a thread with program authoring instructions.
      if (version !== sceneVersion) return prepare(host, version);
      timing.standbyHit = !!spare;
      const pair = spare ?? prepare(host);
      spare = undefined;
      return pair;
    },
    fill,
    close() {
      closed = true;
      spare?.stop();
      spare = undefined;
    }
  };
}

async function* modelStream(model, request, timing, host, version) {
  const { question, history, instructions, signal, assistant } = request;
  signal.throwIfAborted();
  if (instructions !== authoring[version]) throw new Error('Unexpected Agent instructions');
  signal.addEventListener('abort', model.stop, { once: true });
  try {
    // Only this private model pipe receives the key. It is never part of an SWP action.
    const apiKey = responsesKey();
    model.send({ question, history, effort: efforts[assistant], apiKey });
    for await (const line of model.lines) {
      const value = JSON.parse(line);
      if (typeof value === 'string') {
        if (value.trim()) timing.deltaMs ??= timing.now();
        yield value;
      } else if (value?.stage === 'scene' && version === sceneVersion) {
        timing.sceneSelectedMs ??= timing.now();
      } else if (value?.stage === 'sent' && value.continuation) {
        timing.continuationSentMs = timing.now();
      } else if (value?.stage === 'sent' && timing.sentMs === undefined) {
        timing.sentMs = timing.now();
        timing.connectionReused = value.reused === true;
        // Start after dispatch. Even a short greeting should leave the next
        // action enough time to authenticate its own SWP connection.
        host.standby.fill();
      } else if (value?.stage === 'headers' && Number.isInteger(value.status)) {
        if (value.continuation) {
          timing.continuationHeadersMs = timing.now();
          timing.continuationStatus = value.status;
        } else {
          timing.apiHeadersMs = timing.now();
          timing.apiStatus = value.status;
        }
      } else if (Number.isSafeInteger(value?.readyForMs) && timing.turnMs === undefined) {
        timing.turnMs = timing.now();
        timing.readyForMs = value.readyForMs;
      } else throw new TypeError('Model delta expected');
    }
    if ((await model.exited) !== 0) throw new Error('Model interrupted');
  } finally {
    signal.removeEventListener('abort', model.stop);
    model.stop();
  }
}

// One private hub and two authenticated peers per action. The Python consumer
// can wait for a long inference without changing the browser SDK's timeout.
async function exchange(host, input, signal, emit, timing, version) {
  signal.throwIfAborted();
  const pair = host.standby.take(version, timing);
  signal.addEventListener('abort', pair.stop, { once: true });
  try {
    const lines = pair.hub.lines;
    await pair.send(input, signal, timing);
    for await (const line of lines) {
      signal.throwIfAborted();
      const outcome = JSON.parse(line);
      if (outcome.refs?.[0] !== input.id) throw new Error('Unexpected action');
      if (timing.contentMs === undefined && outcome.data?.blocks && hasUIContent(outcome.data.blocks))
        timing.contentMs = timing.now();
      for (const block of outcome.data?.blocks ?? []) {
        if (block.type === 'stage') (timing.sceneStagesMs ??= []).push(timing.now());
        if (block.type === 'app') timing.sceneClosedMs ??= timing.now();
      }
      emit(outcome);
      if (!['accepted', 'running'].includes(outcome.status)) return;
    }
    throw new Error('Missing terminal');
  } finally {
    signal.removeEventListener('abort', pair.stop);
    pair.stop();
    host.standby.fill();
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
    !Object.hasOwn(efforts, input.params.assistant)
  )
    throw new Error('Invalid input');
  return input;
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

export async function createBackend({ model, modelScript = 'model.py', textFirst, prewarm }) {
  responsesKey();
  const workspace = swpWorkspace();
  const sdk = resolve(workspace, 'packages/star-world-protocol/typescript/dist/index.js');
  if (!existsSync(sdk))
    throw new Error(
      '请在完整 Star Space 工作区运行 pnpm --filter @star/swp build 并检查 STAR_SWP_WORKSPACE。'
    );
  // The workers load their own packages. Avoid a third Python import pass
  // and let Vite serve the page while uv locates the workspace interpreter.
  const [{ stdout }, { Connection }] = await Promise.all([
    promisify(execFile)('uv', ['run', '--frozen', 'python', '-c', 'import sys; print(sys.executable)'], {
      cwd: workspace,
      encoding: 'utf8',
      timeout: 15000
    }),
    import(pathToFileURL(sdk))
  ]);
  const env = Object.fromEntries(
    ['PATH', 'HOME', 'TMPDIR', 'LANG'].filter((k) => process.env[k]).map((k) => [k, process.env[k]])
  );
  const host = {
    workspace,
    python: stdout.trim(),
    model,
    modelScript,
    Connection,
    env,
    prewarm,
    textFirst
  };
  host.standby = standby(host);
  return {
    ...host.standby,
    readInput,
    run(input, signal, emit, timing, revision) {
      const version = revision === '4' ? sceneVersion : revision === '3' ? programVersion : chatVersion;
      return exchange(host, input, signal, emit, timing, version);
    }
  };
}

export async function startLiveChat({ port = 5198, ...options } = {}) {
  const settings = chatSettings(options);
  const backend = await createBackend(settings);
  return preview({
    preview: { host: '127.0.0.1', port, strictPort: true, cors: false },
    plugins: [
      {
        name: 'aui-live-chat',
        enforce: 'pre',
        configurePreviewServer(server) {
          mountChat(server, settings, backend);
          server.httpServer.once('listening', backend.fill);
        }
      }
    ]
  });
}

if (import.meta.main) {
  const server = await startLiveChat({ port: Number(process.env.AUI_CHAT_PORT ?? 5198) });
  console.log('AUI Chat · http://127.0.0.1:' + server.httpServer.address().port + '/chat');
}
