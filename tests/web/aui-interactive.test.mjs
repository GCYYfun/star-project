import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, fork, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';

const cwd = resolve('aui');
const local = resolve('test-results/pw-browsers');
if (existsSync(local)) process.env.PLAYWRIGHT_BROWSERS_PATH ??= local;
let sdk, browser, server, urls;
before(async () => {
  execFileSync('pnpm', ['build'], { cwd, stdio: 'inherit', timeout: 240000 });
  execFileSync(process.execPath, ['examples/interactive/build.mjs'], {
    cwd,
    stdio: 'inherit',
    timeout: 90000
  });
  const consumer = createRequire(resolve(cwd, 'package.json'));
  sdk = await import(pathToFileURL(consumer.resolve('aui/interactive')));
});
after(async () => {
  if (server?.connected) server.disconnect();
  await browser?.close();
});

const resources = {
  images: { peaks: 'https://example.org/private/picture.jpg', invalid: 'javascript:alert(1)' },
  intervals: {
    free: [
      { id: 'a', label: '周二', start: 840, end: 900, detail: '草稿甲' },
      { id: 'b', label: '周四', start: 960, end: 1020, detail: '草稿乙' }
    ]
  }
};
const slider = '@ui {"type":"slider","id":"n","label":"长度","min":-1,"max":3,"step":0.25,"initial":1}';
const fine =
  '@ui {"type":"slider","id":"n","label":"读数","min":999999900.000009,"max":999999900.010009,"step":0.000001,"initial":999999900.000009}';
const metric = '@ui {"type":"metric","label":"结果","value":["*","$n",60]}';
const example = (options) => sdk.createInteractivePrompt(options).split('示例输出\n')[1];

function compile(chunks, options = resources, end = 'complete') {
  const stream = sdk.createInteractiveStream('demo', options);
  for (const chunk of chunks) stream.push(chunk);
  assert.equal(stream.finish(end), true);
  assert.equal(stream.finish(), false);
  assert.equal(stream.push('迟到'), false);
  return stream.runtime;
}

test('interactive modules compose without a legacy SDK or a UI framework', async () => {
  const consumer = createRequire(resolve(cwd, 'package.json'));
  for (const name of ['aui/answer', 'aui/answer/view']) {
    assert.throws(() => consumer.resolve(name), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' });
  }
  for (const name of [
    'AnswerCompiler',
    'AnswerRuntime',
    'createAnswerStream',
    'createAnswerPrompt',
    'receiveAnswer'
  ]) {
    assert.equal(name in sdk, false);
  }

  // Use a fresh loader so an earlier import cannot hide client-only dependencies.
  execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
    import { registerHooks } from 'node:module';
    registerHooks({
      resolve(name, context, next) {
        if (!name.startsWith('aui/interactive') && !name.startsWith('.') && !name.startsWith('node:'))
          throw new Error('Unexpected external dependency ' + name);
        return next(name, context);
      }
    });
    for (const part of ['/protocol', '/prompt', '/compiler', '/state', '/runtime', '/adapters/swp', ''])
      await import('aui/interactive' + part);
  `
    ],
    { cwd }
  );

  const use = (part) => import(pathToFileURL(consumer.resolve('aui/interactive/' + part)));
  const { StreamingCompiler } = await use('compiler');
  const { InteractiveRuntime } = await use('runtime');
  const { sceneVersion } = await use('protocol');
  const { createInteractivePrompt } = await use('prompt');
  const { receiveOutcome } = await use('adapters/swp');
  const { createStateAdapter } = await use('state');
  assert.equal(sceneVersion, 'aui/4');
  assert.match(createInteractivePrompt({}, sceneVersion), /@ui /);
  const compiler = new StreamingCompiler('modules', sceneVersion);
  const runtime = new InteractiveRuntime('modules', {}, sceneVersion);
  assert.ok(Object.isFrozen(runtime.state));
  assert.equal('input' in runtime.state || 'receive' in runtime.state, false);
  const selection = createStateAdapter(
    runtime.state,
    ({ items }) => ({ value: items.find((item) => item.type === 'slider')?.current }),
    (a, b) => a.value === b.value
  );
  const seen = [];
  const stop = selection.subscribe((slice) => seen.push(slice.value));
  const send = (status, data) => receiveOutcome(runtime, { status, refs: ['modules'], data });
  assert.ok(send('accepted', null));
  const first = compiler.push(slider + '\n');
  assert.ok(send('running', first));
  assert.equal(send('running', first), false);
  assert.equal(runtime.input('n', 2).value, 2);
  const selected = selection.getSnapshot();
  assert.ok(send('completed', compiler.finish('complete', metric)));
  assert.equal(selection.snapshot, selected);
  assert.match(runtime.snapshot.text, /120/);
  assert.deepEqual(seen, [undefined, 1, 2]);
  stop();
  assert.equal(runtime.input('n', 3).value, 3);
  assert.deepEqual(seen, [undefined, 1, 2]);
  assert.deepEqual(selection.getSnapshot(), { value: 3 });
  assert.match(runtime.snapshot.text, /180/);
});

test('authoring examples compile across arbitrary stream boundaries', () => {
  const prompt = sdk.createInteractivePrompt(resources);
  assert.doesNotMatch(prompt, /https:|private|javascript:|草稿甲|草稿乙/);
  assert.match(prompt, /peaks/);
  assert.doesNotMatch(sdk.createInteractivePrompt(), /dataRef/);
  const fence = '\x60'.repeat(3);
  const source = [
    '中文 🌅 <b>原样</b>  ',
    fence + 'md',
    slider,
    fence,
    '  ~~~~',
    metric,
    '~~~',
    slider,
    '~~~~',
    example(resources),
    '末尾 😀'
  ].join('\r\n');
  const whole = compile([source]).snapshot;
  assert.deepEqual(
    whole.items.map((i) => i.type),
    ['text', 'slider', 'metric', 'text', 'plot', 'image', 'intervals', 'detail', 'text']
  );
  assert.ok(whole.text.startsWith('中文 🌅 <b>原样</b>  \r\n'));
  assert.ok(whole.text.includes(slider));
  assert.ok(whole.text.endsWith('末尾 😀'));
  assert.match(whole.text, /60 分钟/);
  assert.match(whole.text, /已选 周二 14:00–15:00/);
  for (let i = 0; i <= source.length; i++) {
    const split = compile([source.slice(0, i), source.slice(i)]).snapshot;
    assert.deepEqual(split.items, whole.items, 'split at ' + i);
    assert.equal(split.text, whole.text);
  }
  const units = compile(source.split('')).snapshot;
  assert.deepEqual(units.items, whole.items);
  const stream = sdk.createInteractiveStream('prefix');
  stream.push('马上可读');
  assert.equal(stream.runtime.snapshot.text, '马上可读');
  stream.push('\n' + slider);
  assert.equal(stream.runtime.input('n', 2), null);
  stream.push('\n');
  assert.equal(stream.runtime.input('n', 2).value, 2);
  stream.push('\n' + metric);
  stream.finish('stopped');
  assert.match(stream.runtime.snapshot.text, /未接收完整/);
  assert.equal(stream.runtime.input('n', 1), null);
  assert.equal(compile([slider], {}, 'error').snapshot.items[0].type, 'notice');
  assert.equal(compile(['@u', 'nit']).snapshot.text, '@unit');
  assert.equal(compile(['\ud800', 'X']).snapshot.text, '�X');
});

test('untrusted input cannot add capabilities or unbounded work', () => {
  assert.throws(() => new sdk.InteractiveRuntime('../demo'), TypeError);
  const bad = [
    'bad json',
    '{"type":"approval","approved":true}',
    '{"type":"receipt","success":true}',
    '{"type":"image","src":"https://invalid.example","alt":"x"}',
    '{"type":"metric","label":"x","value":["eval","alert(1)"]}',
    '{"type":"metric","label":"x","value":"$x"}',
    '{"type":"plot","label":"x","domain":[0,0],"range":[0,1],"value":"$x"}',
    slider.slice(4),
    slider.slice(4).replace('"n"', '"constructor"'),
    slider.slice(4).replace('"n"', '"n2"').replace('0.25', '0'),
    '{"type":"metric","label":"x","value":"$missing"}',
    '{"type":"detail","label":"x","selection":"n"}',
    '{"type":"metric","label":"x","value":1e999}',
    '{"type":"metric","label":"x","value":' + '["sin",'.repeat(50) + '0' + ']'.repeat(50) + '}',
    '{"type":"image","dataRef":"peaks","alt":"x","__proto__":{}}',
    ' '.repeat(2100)
  ];
  const source = [
    '首段',
    slider,
    ...bad.map((line) => '@ui ' + line),
    '@ui {"type":"image","dataRef":"invalid","alt":"图一"}',
    '@ui {"type":"image","dataRef":"missing","alt":"图二"}',
    '@ui {"type":"metric","label":"零除","value":["/",1,0]}',
    '@ui {"type":"plot","label":"渐近线","domain":[-1,1],"range":[-10,10],"value":["/",1,"$x"]}',
    metric,
    '末段'
  ].join('\n');
  const runtime = compile(source.split(''));
  const { items, text } = runtime.snapshot;
  assert.ok(text.startsWith('首段'));
  assert.ok(text.endsWith('末段'));
  assert.equal(items.filter((i) => i.type === 'notice').length, bad.length);
  assert.deepEqual(
    items.filter((i) => i.type === 'image').map((i) => i.src),
    [undefined, undefined]
  );
  assert.match(text, /无法计算/);
  assert.doesNotMatch(text, /script|invalid.example|success|eval|Infinity|NaN/);
  assert.equal(items.find((i) => i.type === 'plot').samples[96], null);
  for (const n of [NaN, Infinity, 3.25, -1.01, '2', 0.01, 1]) assert.equal(runtime.input('n', n), null);
  assert.equal(runtime.input('n', -0.25).value, -0.25);
  assert.match(runtime.snapshot.text, /-15/);
  const precise = compile([fine + '\n@ui {"type":"metric","label":"当前","value":"$n"}']);
  assert.equal(precise.input('n', 999999900.00001)?.value, 999999900.00001);
  assert.equal(precise.snapshot.text, '读数  999999900.00001\n当前  999999900.00001');
  assert.equal(precise.input('n', 999999900.0000105), null);
  assert.equal(compile([fine.replace('.010009', '.010010')]).snapshot.items[0].type, 'notice');
  const large = '行'.repeat(40000);
  assert.equal(
    compile([large]).snapshot.text,
    compile([large.slice(0, 8191), large.slice(8191)]).snapshot.text
  );
  assert.match(compile([large]).snapshot.text, /超过显示上限/);
  const many = compile(['@ui {}\n'.repeat(1000)]).snapshot;
  assert.equal(many.items.length, 65);
  assert.match(many.text, /超过显示上限/);

  const local = structuredClone(resources);
  const host = new sdk.InteractiveRuntime('wire', local);
  local.intervals.free[0].detail = '事后篡改';
  const compiler = new sdk.StreamingCompiler('wire');
  const first = structuredClone(compiler.push('已收到\n' + slider + '\n'));
  for (const change of [
    { version: 'aui/0' },
    { answerId: 'other' },
    { revision: 2 },
    { status: 'approved' },
    { status: 'streaming', blocks: [] },
    { blocks: [...first.blocks, { type: 'receipt' }] },
    { blocks: [...first.blocks, first.blocks[1]] },
    { blocks: [{ type: 'text', text: '\ud800' }] },
    { blocks: [{ type: 'image', dataRef: 'peaks', alt: 'x', src: 'https://invalid.example' }] },
    { blocks: [{ type: 'text', text: large }] },
    { extra: true }
  ]) {
    assert.equal(host.receive({ ...first, ...change }), false);
    assert.equal(host.snapshot.revision, 0);
    assert.equal(host.snapshot.text, '');
  }
  assert.ok(host.receive(first));
  first.blocks[1].max = 99;
  assert.equal(host.input('n', 98), null);
  // A Svelte host may already have wrapped the decoded frame in reactive proxies.
  const reactive = new sdk.InteractiveRuntime('proxy');
  const plot = '@ui {"type":"plot","label":"值","domain":[0,1],"range":[0,3],"value":["*","$n","$x"]}';
  const wrapped = structuredClone(
    new sdk.StreamingCompiler('proxy').finish('complete', [slider, metric, plot].join('\n'))
  );
  const [, result, graph] = wrapped.blocks;
  wrapped.blocks = wrapped.blocks.map((block) => new Proxy(block, {}));
  result.value = new Proxy(result.value, {});
  assert.ok(reactive.receive(wrapped));
  result.value[2] = 120;
  graph.domain[1] = 0;
  graph.value[1] = 0;
  assert.ok(reactive.input('n', 2));
  assert.equal(reactive.snapshot.items[1].display, '120');
  assert.equal(reactive.snapshot.items[2].samples.at(-1), 2);
  assert.ok(
    host.receive(
      compiler.finish(
        'complete',
        '@ui {"type":"intervals","dataRef":"free","label":"时段","id":"slot"}\n@ui {"type":"detail","selection":"slot","label":"草稿"}'
      )
    )
  );
  assert.match(host.snapshot.text, /草稿甲/);
  assert.equal(host.input('slot', 'other'), null);
  assert.equal(host.input('slot', 'b').value, 'b');
  assert.equal(host.input('slot', 'b'), null);
  const readOnly = compile(['@ui {"type":"intervals","dataRef":"free","label":"时段"}']);
  const original = readOnly.snapshot;
  assert.equal(original.items[0].type, 'intervals');
  assert.equal(readOnly.input(undefined, 'b'), null);
  assert.equal(readOnly.input('free', 'a'), null);
  assert.equal(readOnly.snapshot, original);
  assert.doesNotMatch(readOnly.snapshot.text, /已选/);
  const invalidSlots = structuredClone(resources);
  invalidSlots.intervals.free[1].id = 'a';
  const noSelection = compile([example(resources)], invalidSlots);
  assert.equal(noSelection.input('slot', 'a'), null);
  assert.doesNotMatch(noSelection.snapshot.text, /草稿甲|草稿乙/);
  assert.match(host.snapshot.text, /草稿乙/);
  assert.throws(() => {
    host.snapshot.items[0].text = 'mutate';
  }, TypeError);
});

async function roundTrip(t) {
  const root = resolve(process.env.STAR_SWP_WORKSPACE ?? '.');
  const { Connection } = await import(
    pathToFileURL(resolve(root, 'packages/star-world-protocol/typescript/dist/index.js'))
  );
  const router = spawn(
    'uv',
    ['run', '--frozen', 'python', resolve('tests/interop/aui_interactive_router.py')],
    { cwd: root, stdio: ['pipe', 'pipe', 'inherit'] }
  );
  const exit = once(router, 'exit');
  t.after(async () => {
    router.stdin.end();
    const [code] = await exit;
    assert.equal(code, 0);
  });
  const lines = createInterface({ input: router.stdout });
  const { value: url } = await lines[Symbol.asyncIterator]().next();
  assert.match(url, /^ws:\/\/127\.0\.0\.1:\d+\/swp$/);
  let generated;
  const tool = sdk.createInteractiveTool(async function* (request) {
    generated = request;
    yield* request.instructions.split('示例输出\n')[1].split('');
    yield* Array(50).fill('\n后续');
  });
  const { spec } = tool;
  const writer = await Connection.connect(url, {
    identity: 'writer',
    ticket: 'local-writer',
    accepts: [],
    tools: [tool]
  });
  try {
    const reader = await Connection.connect(url, {
      identity: 'reader',
      ticket: 'local-reader',
      accepts: []
    });
    try {
      const actionId = 'demo-reader';
      const runtime = new sdk.InteractiveRuntime(actionId);
      const history = [];
      const accepted = [];
      let intent;
      const result = await reader.call(
        'writer',
        spec.name,
        '1',
        'display',
        { question: '帮我换算小时' },
        {
          actionId,
          onUpdate(outcome) {
            history.push(outcome);
            accepted.push(sdk.receiveOutcome(runtime, outcome));
            intent ??= runtime.input('hours', 3);
          }
        }
      );
      assert.equal(result.status, 'completed');
      assert.equal(generated.question, '帮我换算小时');
      assert.equal(generated.sender, 'reader');
      assert.equal(generated.answerId, actionId);
      assert.equal(generated.instructions, sdk.createInteractivePrompt());
      assert.ok(accepted.every(Boolean));
      assert.equal(history.length, 31);
      assert.equal(result.sequence, 31);
      assert.equal(intent?.value, 3);
      assert.ok(sdk.receiveOutcome(runtime, result));
      assert.match(runtime.snapshot.text, /180 分钟/);
      assert.ok(runtime.snapshot.text.endsWith('\n后续'.repeat(50)));
      return { runtime, history, result };
    } finally {
      reader.close();
    }
  } finally {
    writer.close();
  }
}

test('SWP carries ordered frames without resetting answers or replaying input', async (t) => {
  const { runtime, history, result } = await roundTrip(t);
  const copy = new sdk.InteractiveRuntime(runtime.snapshot.answerId);
  assert.equal(sdk.receiveOutcome(copy, history[2]), false);
  assert.equal(sdk.receiveOutcome(copy, { ...history[1], refs: ['other'] }), false);
  assert.equal(sdk.receiveOutcome(copy, { ...history[1], status: 'completed' }), false);
  for (const outcome of [...history, result]) {
    assert.ok(sdk.receiveOutcome(copy, outcome));
    if (outcome.status === 'running') assert.equal(sdk.receiveOutcome(copy, outcome), false);
  }
  assert.equal(copy.snapshot.text, compile([example() + '\n后续'.repeat(50)]).snapshot.text);
  assert.match(copy.snapshot.text, /60 分钟/);
  assert.equal(copy.input('hours', 3).value, 3);
  assert.deepEqual(copy.snapshot, runtime.snapshot);
  assert.equal(sdk.receiveOutcome(copy, result), false);
  const interrupted = new sdk.InteractiveRuntime(copy.snapshot.answerId);
  assert.ok(sdk.receiveOutcome(interrupted, history[1]));
  const prefix = interrupted.snapshot.text;
  assert.ok(sdk.receiveOutcome(interrupted, { ...result, status: 'failed' }));
  assert.equal(interrupted.snapshot.status, 'error');
  assert.equal(interrupted.snapshot.text, prefix);
  assert.equal(sdk.receiveOutcome(interrupted, history[2]), false);
  const cancelled = new sdk.InteractiveRuntime(copy.snapshot.answerId);
  assert.equal(sdk.receiveOutcome(cancelled, { ...result, refs: null }), false);
  assert.ok(sdk.receiveOutcome(cancelled, { ...result, status: 'cancelled' }));
  assert.equal(cancelled.snapshot.status, 'stopped');
  assert.equal(sdk.receiveOutcome(cancelled, history[1]), false);
  const prose = new sdk.InteractiveRuntime('short');
  function* sentences() {
    yield '第';
    yield '一句。';
    assert.equal(prose.snapshot.text, '第一句。');
    yield '第二句！';
    assert.equal(prose.snapshot.text, '第一句。第二句！');
    yield '收尾';
  }
  const end = await sdk.streamFrames(
    {
      id: 'short',
      signal: new AbortController().signal,
      running: (frame) => assert.ok(prose.receive(frame))
    },
    sentences()
  );
  assert.ok(prose.receive(end));
  assert.equal(prose.snapshot.text, '第一句。第二句！收尾');
  const compressed = [];
  const stream = new sdk.InteractiveRuntime('long');
  const terminal = await sdk.streamFrames(
    {
      id: 'long',
      signal: new AbortController().signal,
      running: (f) => compressed.push(f)
    },
    ['开头\n'.repeat(80), '长'.repeat(40000)]
  );
  assert.ok(compressed.length <= 30);
  for (const frame of [...compressed, terminal]) assert.ok(stream.receive(frame));
  assert.equal(stream.snapshot.status, 'complete');
  assert.match(stream.snapshot.text, /超过显示上限/);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    sdk.streamFrames({ id: 'aborted', signal: controller.signal, running: () => assert.fail() }, ['no']),
    { name: 'AbortError' }
  );
});

async function visit(t, options = {}) {
  if (!server) {
    server = fork('tests/preview.mjs', { cwd });
    [urls] = await Promise.race([
      once(server, 'message'),
      once(server, 'exit').then(() => {
        throw new Error('AUI preview stopped');
      })
    ]);
    const { chromium } = await import('playwright');
    browser = await chromium.launch({ channel: process.env.STAR_BROWSER || undefined });
  }
  const context = await browser.newContext({
    baseURL: urls.site,
    viewport: { width: 1100, height: 820 },
    reducedMotion: 'reduce',
    permissions: ['clipboard-read', 'clipboard-write'],
    ...options
  });
  const errors = [];
  context.on('weberror', (e) => errors.push(e.error().message));
  const page = await context.newPage();
  page.setDefaultTimeout(25000);
  page.setDefaultNavigationTimeout(60000);
  page.on('console', (m) => {
    if (/hydration_mismatch/.test(m.text())) errors.push(m.text());
  });
  t.after(async () => {
    await context.close();
    assert.deepEqual(errors, []);
  });
  return page;
}

const button = (page, name) => page.getByRole('button', { name, exact: true });
const narrow = { viewport: { width: 320, height: 720 } };
const reading = (page) => page.locator('[data-aui-interactive]').last();

async function fits(page) {
  const overflow = await page.evaluate(() =>
    [
      document.documentElement,
      ...document.querySelectorAll('[data-aui-interactive],[data-block],[role=log]')
    ]
      .filter((el) => el.scrollWidth > el.clientWidth + 1)
      .map((el) => el.dataset.block ?? el.tagName)
  );
  assert.deepEqual(overflow, []);
}

async function clipboard(page) {
  const last = page.locator('[data-answer]').last();
  await button(last, '复制回复').click();
  await button(last, '已复制').waitFor();
  return page.evaluate(() => navigator.clipboard.readText());
}

async function chat(t, options) {
  const page = await visit(t, options);
  await page.goto('/chat');
  await button(page, '播放动效').waitFor();
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 5000));
  return page;
}

test('offline SDK example replays frames and preserves input without a server', async (t) => {
  const file = (name) => resolve(cwd, '.svelte-kit/interactive-sdk', name);
  const contents = (name) => readFileSync(file(name), 'utf8').trimEnd();
  assert.equal(contents('agent-instructions.txt'), sdk.createInteractivePrompt());
  assert.deepEqual(JSON.parse(contents('aui-1.schema.json')), sdk.baseFrameSchema);
  assert.equal(contents('agent-instructions-v2.txt'), sdk.createInteractivePrompt({}, sdk.chatVersion));
  assert.deepEqual(JSON.parse(contents('aui-2.schema.json')), sdk.chatFrameSchema);
  assert.equal(
    contents('agent-instructions-v3.txt'),
    sdk.createInteractivePrompt({}, sdk.programVersion)
  );
  assert.deepEqual(JSON.parse(contents('aui-3.schema.json')), sdk.programFrameSchema);
  assert.deepEqual(JSON.parse(contents('aui-4.schema.json')), sdk.sceneFrameSchema);
  assert.equal(contents('agent-instructions-v4.txt'), sdk.createInteractivePrompt({}, sdk.sceneVersion));
  const reader = new sdk.InteractiveRuntime('external-reader');
  let changed;
  for (const line of contents('example.ndjson').split('\n')) {
    assert.ok(reader.receive(JSON.parse(line)));
    changed ??= reader.input('hours', 5);
  }
  assert.equal(reader.snapshot.status, 'complete');
  assert.match(reader.snapshot.text, /300 分钟/);

  const page = await visit(t, narrow);
  await page.context().setOffline(true);
  const requests = [];
  page.on('request', (request) => {
    if (/^https?:/.test(request.url())) requests.push(request.url());
  });
  await page.goto(pathToFileURL(file('interactive-demo.html')).href);
  await button(page, '分步回放').click();
  const view = reading(page);
  assert.equal(await view.getAttribute('data-aui-interactive'), 'streaming');
  assert.equal(await view.locator('[data-block=plot]').count(), 0);
  await view.getByRole('slider', { name: '频率' }).press('ArrowRight');
  await button(page, '接收下一帧').click();
  await view.locator('[data-block=plot]').waitFor();
  await button(page, '协议帧').click();
  assert.match(await page.locator('pre').innerText(), /"revision": 3/);
  await button(page, '接收下一帧').click();
  await button(page, '接收下一帧').click();
  await button(page, '纯文本').click();
  assert.match(await page.locator('pre').innerText(), /3 Hz[\s\S]*6 个/);
  await fits(page);

  // The offline example receives the entire program in one operation. Observe
  // the worker startup surface before clicking so a fast first paint can't race us.
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      const area = document.querySelector(
        '[data-interactive-loading=region] [data-interactive-placeholder]'
      );
      if (!area) return;
      window.loadingHeight = area.getBoundingClientRect().height;
      observer.disconnect();
    });
    observer.observe(document.querySelector('article'), { childList: true, subtree: true });
  });
  await button(page, '旋转棱柱').click();
  const app = view.locator('[data-program="ready"]');
  const drawing = app.locator('.stage');
  await drawing.waitFor();
  const height = await page.evaluate(() => window.loadingHeight);
  assert.ok(height > 100, 'Expected an offline loading surface');
  assert.equal(await view.locator('[data-interactive-loading]').count(), 0);
  assert.ok(Math.abs(height - (await drawing.boundingBox()).height) < 2);
  const edge = drawing.locator('path').first();
  const path = await edge.getAttribute('d');
  await drawing.press('ArrowRight');
  await page.waitForFunction(
    (initial) => document.querySelector('[data-program] .stage path')?.getAttribute('d') !== initial,
    path
  );
  const values = app.locator('dd');
  assert.deepEqual(await values.allInnerTexts(), ['10', '15', '7']);
  await app.getByRole('slider', { name: '底面边数' }).press('ArrowRight');
  await app.locator('dd').getByText('18', { exact: true }).waitFor();
  assert.deepEqual(await values.allInnerTexts(), ['12', '18', '8']);
  assert.match(await page.locator('pre').innerText(), /棱\s+18/);
  assert.doesNotMatch(await page.locator('pre').innerText(), /@app|s\.n|orbit/);
  await button(page, '分段几何').click();
  await app.locator('input[aria-label="宽度"]').press('ArrowRight');
  await app.getByText('1.7', { exact: true }).waitFor();
  const before = await drawing.locator('path').count();
  await button(page, '接收下一帧').click();
  await app.getByText('椭球与六个面相切').waitFor();
  assert.ok((await drawing.locator('path').count()) > before);
  await button(page, '接收下一帧').click();
  await app.locator('dd').getByText('52.36%', { exact: true }).waitFor();
  assert.deepEqual(await values.allInnerTexts(), ['2.04', '1.07', '52.36%']);
  await button(page, '接收下一帧').click();
  assert.equal(await view.getAttribute('data-aui-interactive'), 'complete');
  await fits(page);
  assert.deepEqual(requests, []);
});

test('packaged renderer hydrates and rejects untrusted resources', async (t) => {
  const page = await visit(t, narrow);
  const html = await (await page.request.get(urls.interactive)).text();
  assert.match(html, /data-aui-interactive="complete"/);
  assert.match(html, /三倍是 3/);
  assert.doesNotMatch(html, /<img [^>]*invalid\.example/);
  const requests = [];
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === '127.0.0.1') return route.continue();
    requests.push(url.href);
    return route.abort();
  });
  await page.goto(urls.interactive);
  await page.locator('[data-ready="true"]').waitFor();
  assert.equal(await page.locator('[data-changes]').innerText(), '0');
  assert.equal(await page.getByRole('button').count(), 0);
  await page.getByText('图片暂不可用').nth(1).waitFor();
  assert.equal(await page.locator('img').count(), 0);
  assert.equal(await page.locator('[data-block=notice]').count(), 2);
  assert.match(await reading(page).innerText(), /不可用的图[\s\S]*丢失的图[\s\S]*末尾/);
  const control = page.getByRole('slider', { name: '输入' });
  await control.press('ArrowRight');
  assert.equal(await control.inputValue(), '1.5');
  assert.equal(await page.locator('[data-custom]').innerText(), '三倍是 4.5');
  assert.equal(await page.locator('[data-changes]').innerText(), '1');
  await fits(page);
  assert.deepEqual(requests, []);

  await page.goto('/docs/interactive-renderer');
  await button(page, '播放动效').waitFor();
  await page.getByRole('slider', { name: '时长' }).press('ArrowRight');
  assert.match(await reading(page).innerText(), /180 分钟/);
  await page.getByText('编辑回答内容', { exact: true }).click();
  await page.getByRole('textbox', { name: '回答内容' }).fill(slider + '\n' + metric);
  await button(page, '更新预览').click();
  await page.getByRole('slider', { name: '长度' }).press('ArrowRight');
  assert.match(await reading(page).innerText(), /75/);
  await page.getByRole('textbox', { name: '回答内容' }).fill(fine);
  await button(page, '更新预览').click();
  const precise = page.getByRole('slider', { name: '读数' });
  await precise.press('ArrowRight');
  assert.equal(await precise.getAttribute('aria-valuetext'), '999999900.00001');
  assert.ok((await reading(page).innerText()).includes('999999900.00001'));
  await fits(page);
});

// Stop the simulated source at observable protocol boundaries. The worker
// runs on its own clock and can still process real input between deliveries.
async function advanceTo(page, target) {
  for (let i = 0; i < 120; i++) {
    if (await target.count()) return;
    await page.clock.runFor(100);
  }
  assert.fail('Stream did not reach ' + target);
}

test('interactive chat shortcuts match the renderer presets', async (t) => {
  const page = await visit(t, narrow);
  const { interactivePresets } = await import(resolve(cwd, 'src/routes/docs/interactive/catalog.ts'));
  await page.goto('/docs/interactive-renderer');
  await page.locator('header button[aria-label$="动效"]:enabled').waitFor();
  const select = page.getByRole('combobox', { name: '回答示例' });
  const links = page.getByRole('navigation', { name: '相关示例' });
  for (const [id, title] of interactivePresets) {
    await select.selectOption(id);
    assert.equal(
      await links.getByRole('link', { name: title }).getAttribute('href'),
      '/examples?demo=' + id
    );
    assert.equal(
      await links.getByRole('link', { name: '在 Chat 中体验' }).getAttribute('href'),
      '/chat?demo=' + id
    );
  }
  await page.goto('/examples?demo=geometry');
  await page.locator('header button[aria-label$="动效"]:enabled').waitFor();
  const picker = page.getByRole('combobox', { name: '交互回答示例' });
  assert.equal(await picker.inputValue(), 'geometry');
  await picker.selectOption('prism');
  await page.locator('[data-scene=prism]').waitFor();
  assert.equal(
    await page.getByRole('link', { name: '在 Chat 中体验' }).getAttribute('href'),
    '/chat?demo=prism'
  );
  await fits(page);

  await page.goto('/chat');
  await button(page, '播放动效').waitFor();
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 5000));
  await button(page, '更多提问').click();
  for (const [id, title] of interactivePresets)
    assert.equal(await button(page, title).getAttribute('data-demo'), id);
  for (const [title, result] of [
    ['时长换算', '120 分钟'],
    ['正方形面积', '9 平方米'],
    ['条形比较', '-7 箱']
  ]) {
    await button(page, title).click();
    await advanceTo(page, page.locator('[data-aui-interactive=complete]'));
    assert.ok((await reading(page).innerText()).includes(result), title);
    await fits(page);
    await button(page, '新对话').click();
    await button(page, '更多提问').click();
  }
});

test('chat streams a rotatable prism before the explanation finishes', async (t) => {
  const page = await visit(t);
  const requests = [];
  page.on('request', (r) => {
    if (r.method() !== 'GET' || new URL(r.url()).origin !== new URL(urls.site).origin)
      requests.push(r.url());
  });
  page.on('websocket', (ws) => requests.push(ws.url()));
  await page.goto('/docs/interactive-renderer?preset=prism');
  await page.locator('header button[aria-label$="动效"]:enabled').waitFor();
  const links = page.getByRole('navigation', { name: '相关示例' });
  const launch = links.getByRole('link', { name: '在 Chat 中体验' });
  assert.equal(await launch.getAttribute('href'), '/chat?demo=prism');
  assert.equal(
    await links.getByRole('link', { name: '旋转棱柱' }).getAttribute('href'),
    '/examples?demo=prism'
  );
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 5000));
  await launch.click();
  // Client navigation also waits for an animation frame on the virtual clock.
  await advanceTo(page, page.getByRole('log'));
  const view = reading(page);
  await advanceTo(page, view.locator('[data-block=building]'));
  const waiting = view.locator('[data-interactive-loading=region]');
  assert.equal(await waiting.getByRole('status').innerText(), '正在绘制');
  const area = await waiting.locator('[data-interactive-placeholder]').boundingBox();
  assert.ok(area.height > 100);
  assert.equal(await view.locator('[data-program]').count(), 0);
  assert.doesNotMatch(await view.innerText(), /@app|s\.n|orbit/);

  await advanceTo(page, view.locator('[data-program]'));
  const app = view.locator('[data-program=ready]');
  const drawing = app.locator('button.stage');
  const edge = drawing.locator('path').first();
  await drawing.waitFor();
  assert.equal(await view.locator('[data-interactive-loading]').count(), 0);
  assert.ok(Math.abs(area.height - (await drawing.boundingBox()).height) < 2);
  const before = await edge.getAttribute('d');
  assert.deepEqual(await app.locator('dd').allInnerTexts(), ['15']);
  await drawing.press('ArrowRight');
  await page.waitForFunction(
    (old) => document.querySelector('[data-program] button.stage path')?.getAttribute('d') !== old,
    before
  );
  const slider = app.getByRole('slider', { name: '底面边数' });
  await slider.press('ArrowRight');
  await app.locator('dd').getByText('18', { exact: true }).waitFor();
  await page.clock.runFor(850);
  assert.equal(await view.getAttribute('data-aui-interactive'), 'streaming');
  assert.match(await view.innerText(), /每增加/);
  const rotated = await edge.getAttribute('d');
  await page.clock.runFor(7500);
  assert.equal(await view.getAttribute('data-aui-interactive'), 'complete');
  assert.ok(await slider.evaluate((el) => el === document.activeElement));
  assert.equal(await slider.inputValue(), '6');
  assert.equal(await edge.getAttribute('d'), rotated);
  const copy = await clipboard(page);
  assert.match(copy, /正棱柱[\s\S]*棱数\s+18[\s\S]*每增加/);
  assert.doesNotMatch(copy, /@app|@end|s\.n|orbit/);
  await button(page, '重新回复').click();
  await advanceTo(page, waiting);
  await button(page, '停止回复').click();
  await page.clock.runFor(10000);
  assert.equal(await waiting.count(), 0);
  assert.equal(await view.locator('[data-program]').count(), 0);
  assert.equal(await view.getAttribute('data-aui-interactive'), 'stopped');
  assert.deepEqual(requests, []);
  await page.setViewportSize(narrow.viewport);
  await fits(page);
});

test('interactive region tracks drawing commits and confirms only once', async (t) => {
  const page = await visit(t, { reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    window.pulses = [];
    document.addEventListener('animationstart', ({ target }) => {
      if (!target.hasAttribute('data-interactive-ripple')) return;
      const drawing = target.closest('[data-program]');
      window.pulses.push([drawing.dataset.sceneStep, drawing.querySelectorAll('dd').length]);
    });
  });
  await page.goto('/chat?demo=geometry');
  const view = reading(page);
  const active = view.locator('[data-interactive-region=loading]');
  const complete = view.locator('[data-interactive-region=complete]');
  const slider = view.getByRole('slider', { name: '宽度' });
  await active.getByRole('slider').waitFor();
  const frame = await active.elementHandle();
  const rim = active.locator('canvas');
  const box = await rim.boundingBox();
  const area = await active.boundingBox();
  assert.ok(Math.abs(box.width - area.width) < 2 && Math.abs(box.height - area.height) < 2);
  await slider.press('End');
  await active.getByText('2', { exact: true }).waitFor();
  await view.locator('[data-scene-step="2"]').waitFor();
  assert.deepEqual(await page.evaluate(() => window.pulses), []);
  await complete.locator('dd').getByText('2.40', { exact: true }).waitFor();
  await page.waitForFunction(() => window.pulses.length === 1);
  assert.ok(await complete.evaluate((el, previous) => el === previous, frame));
  assert.ok((await complete.boundingBox()).height > area.height);
  assert.equal(await view.locator('canvas').count(), 0);
  await view.locator('[data-interactive-ripple]').waitFor({ state: 'detached' });
  await slider.press('Home');
  await button(view, '重置交互图').click();
  await complete.locator('dd').getByText('1.92', { exact: true }).waitFor();
  await button(page, '新对话').click();
  await button(page, '历史对话').click();
  await page.getByRole('button', { name: /改变长方体/ }).click();
  await complete.getByRole('slider').waitFor();
  await button(page, '重新回复').click();
  await active.getByRole('slider').waitFor();
  await button(page, '停止回复').click();
  await view.locator('[data-interactive-region=stopped]').waitFor();
  assert.equal(await view.locator('canvas, [data-interactive-ripple]').count(), 0);
  assert.deepEqual(await page.evaluate(() => window.pulses), [['3', 3]]);
});

test('chat extends one geometry scene and isolates stops and retries', async (t) => {
  const page = await chat(t, narrow);
  await button(page, '更多提问').click();
  await button(page, '分段几何').click();
  const view = reading(page);
  const app = view.locator('[data-program=ready]');
  const stage = app.locator('button.stage');
  const width = app.getByRole('slider', { name: '宽度' });
  const step = async (n) => {
    await advanceTo(page, view.locator('[data-scene-target="' + n + '"]'));
    await view.locator('[data-program=ready][data-scene-step="' + n + '"]').waitFor();
  };
  await step(1);
  const loading = app.locator('[data-interactive-loading]');
  assert.equal(await loading.getAttribute('data-interactive-loading'), 'region');
  assert.match(await loading.textContent(), /继续绘制中/);
  const paths = stage.locator('path');
  const box = await paths.count();
  assert.ok(box > 0);
  assert.equal(await app.locator('dd').count(), 0);
  await width.press('ArrowRight');
  await app.getByText('1.7', { exact: true }).waitFor();
  const original = await paths.first().getAttribute('d');
  const bounds = await stage.boundingBox();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.7, bounds.y + bounds.height * 0.6);
  await page.mouse.up();
  await page.waitForFunction(
    (old) => document.querySelector('button.stage path').getAttribute('d') !== old,
    original
  );
  const rotated = await paths.first().getAttribute('d');
  await width.focus();
  const top = (await stage.boundingBox()).y;
  await step(2);
  assert.ok((await paths.count()) > box);
  assert.equal(await app.locator('dd').count(), 0);
  assert.equal(await app.getAttribute('data-scene-pending'), 'true');
  assert.match(await view.innerText(), /先看长方体/);
  await step(3);
  assert.equal(await view.getAttribute('data-aui-interactive'), 'streaming');
  assert.equal(await app.getAttribute('data-scene-pending'), 'false');
  assert.equal(await loading.count(), 0);
  assert.deepEqual(await app.locator('dd').allInnerTexts(), ['2.04', '1.07', '52.36%']);
  assert.equal(await paths.first().getAttribute('d'), rotated);
  assert.ok(await width.evaluate((el) => document.activeElement === el));
  assert.ok(Math.abs((await stage.boundingBox()).y - top) < 1);
  await page.clock.runFor(7000);
  assert.equal(await view.getAttribute('data-aui-interactive'), 'complete');
  assert.equal(await view.locator('[data-program]').count(), 1);
  assert.match(await clipboard(page), /长方体体积\s+2\.04[\s\S]*体积比\s+52\.36%/);
  await fits(page);

  await button(page, '重新回复').click();
  await step(1);
  assert.equal(await width.inputValue(), '1.6');
  await width.press('End');
  await app.getByText('2', { exact: true }).waitFor();
  await button(page, '停止回复').click();
  assert.ok(await width.isDisabled());
  assert.equal(await app.locator('[data-interactive-region=stopped]').count(), 1);
  assert.equal(await loading.count(), 0);
  const frozen = await view.innerText();
  await page.clock.runFor(13000);
  assert.equal(await view.innerText(), frozen);
  assert.equal(await app.getAttribute('data-scene-step'), '1');
  assert.equal(await app.locator('dd').count(), 0);
  assert.doesNotMatch(frozen, /@show|@say|P\.box/);

  await button(page, '重新回复').click();
  await step(1);
  await width.press('End');
  await app.getByText('2', { exact: true }).waitFor();
  await button(page, '新对话').click();
  await page.clock.runFor(13000);
  assert.equal(await width.count(), 0);
  await button(page, '历史对话').click();
  await page.getByRole('button', { name: /改变长方体/ }).click();
  await app.locator('dd').getByText('2.40', { exact: true }).waitFor();
  assert.equal(await width.inputValue(), '2');
  assert.ok(await width.isEnabled());
  assert.equal(await view.getAttribute('data-aui-interactive'), 'complete');

  await page.goto('/examples?demo=geometry');
  await page.locator('[data-scene=geometry]').waitFor();
  assert.equal(
    await page.getByRole('link', { name: '在 Chat 中体验' }).getAttribute('href'),
    '/chat?demo=geometry'
  );
  assert.equal(
    await page.getByRole('link', { name: '交互回答', exact: true }).getAttribute('href'),
    '/agent-messages?component=interactive-renderer&preset=geometry'
  );
});

test('chat preserves early interaction and isolates retries', async (t) => {
  const page = await chat(t);
  await button(page, '更多提问').click();
  await button(page, '波形图解').click();
  await page.clock.runFor(2000);
  const view = reading(page);
  const slider = page.getByRole('slider', { name: '频率' });
  assert.equal(await view.getAttribute('data-aui-interactive'), 'streaming');
  assert.equal(await view.locator('[data-block=plot]').count(), 0);
  await slider.press('ArrowRight');
  assert.equal(await slider.inputValue(), '3');
  await page.clock.runFor(3100);
  assert.ok(await slider.evaluate((el) => el === document.activeElement));
  assert.equal(await view.getAttribute('data-aui-interactive'), 'complete');
  assert.match(await view.innerText(), /6 个/);
  const curve = view.locator('svg path.curve');
  const d = await curve.getAttribute('d');
  assert.doesNotMatch(d, /NaN|Infinity/);
  await slider.press('ArrowRight');
  assert.notEqual(await curve.getAttribute('d'), d);
  assert.match(await clipboard(page), /频率  4 Hz[\s\S]*振幅随时间[\s\S]*8 个[\s\S]*波峰的高度/);

  await button(page, '重新回复').click();
  await page.clock.runFor(2000);
  assert.equal(await slider.inputValue(), '2');
  await slider.press('End');
  await button(page, '新对话').click();
  assert.equal(await slider.count(), 0);
  await page.clock.runFor(5000);
  await button(page, '历史对话').click();
  await page.getByRole('button', { name: /频率提高/ }).click();
  assert.equal(await slider.inputValue(), '6');
  assert.match(await view.innerText(), /12 个/);

  await button(page, '重新回复').click();
  await page.clock.runFor(2000);
  await button(page, '停止回复').click();
  const stopped = await view.innerText();
  assert.match(stopped, /已停止回复/);
  assert.ok(await slider.isDisabled());
  await page.clock.runFor(10000);
  assert.equal(await view.innerText(), stopped);
  assert.equal(await view.locator('svg').count(), 0);
  assert.match(await clipboard(page), /频率  2 Hz/);
  await button(page, '重新回复').click();
  await page.clock.runFor(5100);
  assert.equal(await slider.inputValue(), '2');
  assert.ok(await slider.isEnabled());
  await page.setViewportSize(narrow.viewport);
  await fits(page);
});

test('chat composes pictures and host supplied choices in reading order', async (t) => {
  const page = await chat(t, narrow);
  await fits(page);
  const external = [];
  page.on('request', (request) => {
    if (!['GET', 'HEAD'].includes(request.method())) external.push(request.method());
  });
  await button(page, '更多提问').click();
  await button(page, '比较配图').click();
  await page.clock.runFor(4500);
  const view = reading(page);
  const images = view.locator('img');
  await images.nth(1).waitFor();
  await images.evaluateAll((nodes) => Promise.all(nodes.map((n) => n.decode())));
  assert.deepEqual(
    await view.locator('[data-block]').evaluateAll((nodes) => nodes.map((el) => el.dataset.block)),
    ['text', 'image', 'text', 'image', 'text']
  );
  assert.match(
    await clipboard(page),
    /选雪山[\s\S]*夕阳下的沙丘[\s\S]*橙色的沙丘[\s\S]*月光下的雪山[\s\S]*带路的灯/
  );
  await fits(page);
  const input = page.getByRole('textbox', { name: '消息' });
  async function ask(text) {
    await input.fill(text);
    await input.press('Enter');
    await page.clock.runFor(4100);
  }
  await ask('最早哪天有空？');
  assert.match(await view.innerText(), /周二 14:00–15:00/);
  assert.equal(await view.locator('[data-block]').count(), 1);
  await ask('比较一下空档，哪几天有空？');
  assert.match(await view.innerText(), /周四[\s\S]*16:00–17:00/);
  assert.equal(await page.getByRole('radio').count(), 0);
  assert.equal(await view.locator('[data-block=intervals]').count(), 1);
  await button(page, '新对话').click();
  await button(page, '更多提问').click();
  await button(page, '邀请草稿').click();
  await page.clock.runFor(4100);
  const radios = view.getByRole('radio');
  assert.equal(await radios.count(), 3);
  assert.ok(await radios.first().isChecked());
  await radios.first().press('ArrowDown');
  assert.ok(await radios.nth(1).isChecked());
  assert.match(await view.locator('[data-block=detail]').innerText(), /Alex[\s\S]*周三 10:00–11:00/);
  assert.match(await clipboard(page), /已选 周三 10:00–11:00[\s\S]*邀请草稿[\s\S]*周三 10:00–11:00/);
  assert.equal(await view.getByRole('button').count(), 0);
  assert.equal(await page.locator('[data-permission],[data-tool]').count(), 0);
  await fits(page);
  assert.deepEqual(external, []);
});
