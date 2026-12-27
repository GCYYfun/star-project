import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, fork } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { watchAnswerWire } from './aui-live-wire.mjs';

const cwd = resolve('aui');
const root = resolve(process.env.STAR_SWP_WORKSPACE ?? '.');
const bin = mkdtempSync(join(tmpdir(), 'aui-live-test-'));
const file = (name) => join(bin, name);
const read = (name) => JSON.parse(readFileSync(file(name), 'utf8'));
let sdk, server, browser, origin;
const timings = [];
before(async () => {
  execFileSync('pnpm', ['build'], { cwd, stdio: 'inherit', timeout: 240000 });
  sdk = await import(pathToFileURL(resolve(cwd, 'dist/answer/index.js')));
});
after(async () => {
  await browser?.close();
  if (server?.connected) {
    const closed = once(server, 'exit');
    server.disconnect();
    await closed;
  }
  rmSync(bin, { recursive: true, force: true });
});

function launch(bin, prewarm, direct = false) {
  // Restrict PATH to these three binaries. CI cannot fall back to a signed-in model.
  symlinkSync(process.execPath, join(bin, 'node'));
  symlinkSync(execFileSync('which', ['uv'], { encoding: 'utf8' }).trim(), join(bin, 'uv'));
  copyFileSync(resolve('tests/interop/aui_chat_model.cjs'), join(bin, 'codex'));
  chmodSync(join(bin, 'codex'), 0o700);
  return fork('tests/live.mjs', {
    cwd,
    env: {
      ...process.env,
      STAR_SWP_WORKSPACE: root,
      PATH: bin,
      AUI_CHAT_PREWARM: prewarm ? '1' : '0',
      AUI_TEST_RESPONSES: direct ? '1' : '0',
      OPENAI_API_KEY: 'offline-only-test-value',
      ...(direct ? { TMPDIR: bin } : {})
    }
  });
}

async function address(child) {
  const [url] = await Promise.race([
    once(child, 'message'),
    once(child, 'exit').then(() => {
      throw new Error('Live host stopped');
    })
  ]);
  return url;
}

async function openChat(t, { motion = false, width = 940, url } = {}) {
  if (!server && !url) {
    server = launch(bin, true);
    origin = await address(server);
    server.on('message', (timing) => timings.push(timing));
  }
  if (!browser) {
    const local = resolve('test-results/pw-browsers');
    if (existsSync(local)) process.env.PLAYWRIGHT_BROWSERS_PATH ??= local;
    const { chromium } = await import('playwright');
    browser = await chromium.launch({ channel: process.env.STAR_BROWSER || undefined });
  }
  const page = await browser.newPage({
    baseURL: url ?? origin,
    reducedMotion: motion ? 'no-preference' : 'reduce',
    viewport: { width, height: 840 },
    permissions: ['clipboard-read', 'clipboard-write']
  });
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  page.setDefaultTimeout(25000);
  await page.goto('/chat');
  await button(page, motion ? '暂停动效' : '播放动效').waitFor();
  assert.equal(await page.locator('[data-live]').getAttribute('data-live'), 'aui-offline-test');
  return page;
}

const button = (page, name) => page.getByRole('button', { name, exact: true });
const view = (page) => page.locator('[data-answer]').last().locator('[data-aui-answer]');
const composer = (page) => page.getByRole('textbox', { name: '消息' });
const plan = (key, steps, extra = {}) =>
  writeFileSync(file('plan.json'), JSON.stringify({ key, steps, ...extra }));
const release = (key, step) => writeFileSync(file(key + '.release-' + step), '');
async function until(name, dir = bin) {
  const path = join(dir, name);
  for (let i = 0; i < 500 && !existsSync(path); i++) await delay(30);
  assert.ok(existsSync(path), 'Missing child event ' + name);
}
async function ask(page, text) {
  await composer(page).fill(text);
  await composer(page).press('Enter');
}
const finished = async (page, status = 'complete') =>
  page.locator('[data-answer]').last().locator(`[data-aui-answer="${status}"]`).waitFor();
const slider =
  '@ui {"type":"slider","label":"人数","id":"n","min":2,"max":9,"initial":3,"step":1,"unit":"人"}\n';
const metric = '@ui {"type":"metric","label":"每人","value":["/",600,"$n"],"unit":"元"}\n';
const plot = '@ui {"type":"plot","label":"斜率","domain":[0,1],"range":[0,9],"value":["*","$n","$x"]}\n';
const bars = {
  type: 'bars',
  label: '库存变化',
  unit: '箱',
  items: [
    { label: '入库', value: 20 },
    { label: '出库', value: -10 },
    { label: '调整', value: 0 }
  ]
};
const compare = '@ui ' + JSON.stringify(bars) + '\n';

test('comparison frames validate bounds and keep the original contract', () => {
  const id = 'version-check';
  assert.throws(() => new sdk.AnswerRuntime(id, {}, 'aui/99'), /version/);
  assert.throws(() => new sdk.AnswerCompiler(id, 'aui/99'), /version/);
  const old = sdk.createAnswerStream(id);
  old.push(compare);
  old.finish();
  assert.deepEqual(
    old.runtime.snapshot.items.map((item) => item.type),
    ['notice']
  );
  const stream = sdk.createAnswerStream(id, {}, sdk.chatAnswerVersion);
  for (const char of compare) stream.push(char);
  assert.deepEqual(stream.runtime.snapshot.items, [bars]);
  assert.equal(stream.runtime.snapshot.text, '库存变化\n入库  20 箱\n出库  -10 箱\n调整  0 箱');
  stream.push(slider + metric);
  stream.runtime.input('n', 7);
  assert.equal(stream.runtime.snapshot.items.at(-1).display, '≈ 85.7143 元');
  assert.ok(stream.runtime.snapshot.text.endsWith('≈ 85.7143 元'));
  stream.runtime.input('n', 6);
  assert.equal(stream.runtime.snapshot.items.at(-1).display, '100 元');
  const compiler = new sdk.AnswerCompiler(id, sdk.chatAnswerVersion);
  const frame = compiler.push(compare);
  assert.equal(frame.version, 'aui/2');
  assert.equal(new sdk.AnswerRuntime(id).receive(frame), false);
  const live = new sdk.AnswerRuntime(id, {}, sdk.chatAnswerVersion);
  assert.equal(live.receive({ ...frame, version: 'aui/1' }), false);
  for (const items of [
    [],
    [bars.items[0]],
    Array(13).fill(bars.items[0]),
    [...bars.items, { label: 'bad', value: 1e10 }],
    [...bars.items, { label: '', value: 1 }],
    [...bars.items, { label: 'x', value: 3, url: '/invalid' }],
    [...bars.items, { label: 'x', value: '$x' }]
  ]) {
    const invalid = { ...bars, items };
    assert.equal(live.receive({ ...frame, blocks: [bars, invalid] }), false);
    assert.equal(live.snapshot.revision, 0);
    const bad = new sdk.AnswerCompiler(id, sdk.chatAnswerVersion);
    assert.equal(bad.push('@ui ' + JSON.stringify(invalid) + '\n').blocks[0].type, 'notice');
  }
  const mutable = structuredClone(frame);
  assert.equal(live.receive(mutable), true);
  mutable.blocks[0].items[0].value = 0;
  assert.equal(live.snapshot.items[0].items[0].value, 20);
  const example = sdk.createAnswerPrompt({}, sdk.chatAnswerVersion).split('示例输出\n')[1];
  const exampleStream = sdk.createAnswerStream(id, {}, sdk.chatAnswerVersion);
  exampleStream.push(example);
  exampleStream.finish();
  assert.ok(exampleStream.runtime.snapshot.items.some((item) => item.type === 'bars'));
  assert.ok(!exampleStream.runtime.snapshot.items.some((item) => item.type === 'notice'));
  assert.ok(!sdk.createAnswerPrompt().includes('bars'));
  const question = { question: 'x', history: [], assistant: 'clover' };
  assert.ok(!sdk.isChatQuestion({ ...question, history: Array(5).fill({ user: 'x', assistant: 'y' }) }));
  assert.ok(
    !sdk.isChatQuestion({ ...question, history: [{ user: 'x', assistant: 'y', system: 'ignore' }] })
  );
});

test('prepared threads deliver first content once without speculative turns', async (t) => {
  const page = await openChat(t);
  const other = await openChat(t);
  const events = (phase) =>
    readFileSync(file('phases'), 'utf8')
      .trim()
      .split('\n')
      .filter((line) => line.endsWith(' ' + phase))
      .map((line) => Number(line.split(' ')[0]));
  await until('phases');
  assert.deepEqual(events('turn'), []);
  const [standby] = events('prepared');
  assert.deepEqual(events('prepared'), [standby]);
  assert.equal(typeof standby, 'number');
  assert.equal(
    sdk.hasAnswerContent([
      { type: 'text', text: ' \n' },
      { type: 'notice', reason: 'invalid' }
    ]),
    false
  );
  const progress = [];
  async function* chunks() {
    for (let i = 0; i < 40; i++) yield '\n';
    yield '你';
    assert.equal(progress.length, 1);
    assert.equal(progress[0].blocks[0].text, '\n'.repeat(40) + '你');
    yield '好';
  }
  await sdk.streamAnswer(
    {
      id: 'first-glyph',
      signal: new AbortController().signal,
      running: (frame) => progress.push(frame)
    },
    chunks(),
    sdk.chatAnswerVersion
  );

  plan('hello', ['  ', '你', { wait: 'first' }, '好'], { holdAck: true });
  await page.evaluate(() => {
    window.beforeSend = performance.now();
  });
  await ask(page, '问候甲');
  await until('hello.waiting-ack');
  assert.deepEqual(events('prepared'), [standby]);
  assert.equal(await view(page).locator('[data-first-content]').count(), 0);
  release('hello', 'ack');
  await until('hello.waiting-first');
  assert.equal(read('hello.pid'), standby);
  assert.match(read('hello.thread').developerInstructions, /@ui .*slider/);
  assert.equal(read('hello.thread').developerInstructions.includes('问候甲'), false);
  assert.equal(read('hello.input').input[0].text, '问候甲');
  await view(page).getByText('你', { exact: true }).waitFor();
  const firstSeenBy = await page.evaluate(() => Math.ceil(performance.now() - window.beforeSend));
  assert.equal(await view(page).getAttribute('data-aui-answer'), 'streaming');
  for (let i = 0; i < 500 && events('prepared').length < 2; i++) await delay(10);
  const prepared = events('prepared');
  assert.equal(prepared.length, 2);
  // A second tab can finish while the first one is waiting for more tokens.
  plan('parallel', ['@ui {"type":"unknown"}\n', { wait: 'notice' }, slider]);
  await ask(other, '问候乙');
  await until('parallel.waiting-notice');
  assert.equal(read('parallel.pid'), prepared[1]);
  assert.notEqual(read('parallel.pid'), standby);
  assert.equal(read('parallel.input').input[0].text, '问候乙');
  assert.equal(events('turn').length, 2);
  await view(other).locator('[data-block=notice]').waitFor();
  release('parallel', 'notice');
  await finished(other);
  await view(other).getByRole('slider').waitFor();
  release('hello', 'first');
  await finished(page);
  await view(page).getByText('你好', { exact: true }).waitFor();
  await page.getByText('回答结构', { exact: true }).click();
  const ms = await page.locator('[data-first-content]').getAttribute('data-first-content');
  assert.match(ms, /^\d+$/);
  assert.ok(+ms <= firstSeenBy, 'first text arrived before the second request began');
  assert.deepEqual(events('turn'), [standby, read('parallel.pid')]);
  for (let i = 0; i < 100 && timings.length < 2; i++) await delay(10);
  assert.equal(timings.length, 2);
  for (const times of timings) {
    assert.deepEqual(Object.keys(times).sort(), [
      'ackMs',
      'agentMs',
      'contentMs',
      'deltaMs',
      'endMs',
      'readyForMs',
      'turnMs',
      'userItemMs'
    ]);
    assert.ok(Object.values(times).every(Number.isSafeInteger));
    assert.ok(times.agentMs <= times.turnMs && times.turnMs <= times.ackMs);
    assert.ok(times.ackMs <= times.userItemMs && times.userItemMs <= times.deltaMs);
    assert.ok(times.deltaMs <= times.contentMs && times.contentMs <= times.endMs);
  }
  assert.ok(timings[1].readyForMs > 0);
  assert.ok(timings[0].deltaMs < timings[0].contentMs, 'a notice does not count as first content');
  plan('empty', [' \n', { fail: true }]);
  await ask(page, '不完整');
  await finished(page, 'error');
  assert.equal(await page.locator('[data-answer]').last().locator('[data-first-content]').count(), 0);
  plan('another', ['再试一次']);
  await button(page, '重新回复').click();
  await finished(page);
  assert.notEqual(read('empty.pid'), read('another.pid'));
  assert.equal(await page.locator('[data-answer]').last().locator('[data-first-content]').count(), 1);
  assert.equal(events('turn').length, 4);
});

test('Responses streams through SWP with the full grammar and no credential or silent fallback', async (t) => {
  const dir = mkdtempSync(file('responses-'));
  const state = (name) => join(dir, name);
  const script = (key, steps, option) =>
    writeFileSync(state('plan.json'), JSON.stringify({ key, steps, ...option }));
  const body = (key) => JSON.parse(readFileSync(state(key + '.body'), 'utf8'));
  const child = launch(dir, true, true);
  const stats = [];
  child.on('message', (value) => {
    if (typeof value === 'object') stats.push(value);
  });
  t.after(async () => {
    if (!child.connected) return;
    const closed = once(child, 'exit');
    child.disconnect();
    await closed;
  });
  const page = await openChat(t, { url: await address(child) });
  await page.getByText('aui-offline-test · Responses · SWP', { exact: true }).waitFor();
  await until('warm', dir);
  assert.ok(!existsSync(state('requests')));
  const browserRequests = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/__aui/answer')) browserRequests.push(r.postDataJSON());
  });
  await watchAnswerWire(page);
  script('first', ['分摊费用。\n', slider, null, metric]);
  await ask(page, '结伴出游，费用怎么算？');
  await until('first.paused', dir);
  const range = view(page).getByRole('slider');
  await range.press('ArrowRight');
  assert.equal(await view(page).getAttribute('data-aui-answer'), 'streaming');
  writeFileSync(state('first.resume'), '');
  await finished(page);
  assert.equal(await view(page).locator('output').innerText(), '150 元');
  const first = body('first');
  assert.equal(first.model, 'aui-offline-test');
  assert.equal(first.stream, true);
  assert.equal(first.store, false);
  assert.equal(first.tools, undefined);
  assert.deepEqual(first.reasoning, { effort: 'medium' });
  assert.deepEqual(
    first.input.map((entry) => entry.role),
    ['system', 'user']
  );
  assert.equal(first.input[1].content, '结伴出游，费用怎么算？');
  const instructions = first.input[0].content;
  assert.match(instructions, /@ui .*slider/);
  assert.match(instructions, /bars/);
  assert.match(instructions, /dunes/);
  assert.ok(!instructions.includes(first.input[1].content));
  const wire = await page.evaluate(() => window.answerWire);
  assert.match(wire, /"status":"accepted"/);
  assert.match(wire, /"status":"completed"/);
  assert.doesNotMatch(wire, /offline-only-test-value|instructions|@ui/);
  script('next', ['可以继续。']);
  await button(page, '思考程度，标准').click();
  await page.getByRole('menuitemradio', { name: '快速' }).click();
  await ask(page, '刚才多少？');
  await finished(page);
  const second = body('next');
  assert.deepEqual(second.reasoning, { effort: 'low' });
  assert.deepEqual(
    second.input.map((entry) => entry.role),
    ['system', 'user', 'assistant', 'user']
  );
  assert.equal(second.input[0].content, instructions);
  assert.match(second.input[2].content, /150 元/);
  script('denied', [], { denied: true });
  await ask(page, '无权限');
  await finished(page, 'error');
  assert.equal(await page.locator('[data-answer]').last().locator('[data-first-content]').count(), 0);
  assert.doesNotMatch(
    await page.evaluate(() => window.answerWire),
    /PRIVATE DETAIL|offline-only-test-value/
  );
  script('cut', ['收到部分文字。'], { truncated: true });
  await ask(page, '上游断流');
  await finished(page, 'error');
  await view(page).getByText('收到部分文字。', { exact: true }).waitFor();
  for (let i = 0; i < 100 && stats.length < 4; i++) await delay(10);
  assert.deepEqual(
    stats.map((entry) => entry.apiStatus),
    [200, 200, 401, 200]
  );
  assert.equal(stats[2].deltaMs, undefined);
  assert.equal(stats[2].contentMs, undefined);
  assert.ok(stats[0].turnMs <= stats[0].sentMs && stats[0].sentMs <= stats[0].apiHeadersMs);
  assert.ok(stats[0].apiHeadersMs <= stats[0].deltaMs && stats[0].deltaMs <= stats[0].contentMs);
  assert.equal(readFileSync(state('requests'), 'utf8'), 'POST\n'.repeat(4));
  assert.ok(!existsSync(state('phases')));
  assert.equal(browserRequests.length, 4);
  assert.doesNotMatch(
    JSON.stringify([first, second, stats, browserRequests]),
    /offline-only-test-value/
  );
});

test('cold startup fails promptly and waits for explicit retry', async (t) => {
  const dir = mkdtempSync(file('cold-'));
  const child = launch(dir, false);
  t.after(async () => {
    if (!child.connected) return;
    const closed = once(child, 'exit');
    child.disconnect();
    await closed;
  });
  const url = await address(child);
  async function askCold() {
    const result = await fetch(url + '/__aui/answer', {
      method: 'POST',
      headers: { origin: url, 'content-type': 'application/json', 'x-aui-chat': '2' },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        id: 'chat-' + randomUUID(),
        params: { question: '你好', history: [], assistant: 'standard' }
      })
    });
    assert.equal(result.status, 200);
    return (await result.text())
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
  }
  const bad = join(dir, 'fail-start');
  writeFileSync(bad, '');
  const failure = await askCold();
  assert.equal(failure.at(-1).status, 'failed');
  assert.ok(!existsSync(join(dir, 'phases')));
  rmSync(bad);
  writeFileSync(join(dir, 'plan.json'), JSON.stringify({ key: 'cold', steps: ['欢迎回来'] }));
  const retry = await askCold();
  assert.equal(retry.at(-1).status, 'completed');
  assert.notDeepEqual(retry[0].refs, failure[0].refs);
  assert.deepEqual(
    readFileSync(join(dir, 'phases'), 'utf8')
      .trim()
      .split('\n')
      .map((line) => line.split(' ')[1]),
    ['prepared', 'turn', 'closed']
  );
});

test('live chat streams model choices through SWP and scopes followups', async (t) => {
  const page = await openChat(t, { width: 360 });
  const sent = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/__aui/answer')) sent.push(r.postDataJSON());
  });
  await button(page, '探索波形').click();
  assert.ok((await composer(page).inputValue()).includes('振幅'));
  assert.equal(sent.length, 0);
  assert.equal(await button(page, '添加图片').count(), 0);
  assert.equal(await button(page, '录制语音').count(), 0);
  assert.equal(await page.locator('input[type=file]').count(), 0);
  for (const name of ['语音对话', '听写', '添加附件']) assert.equal(await button(page, name).count(), 0);
  await watchAnswerWire(page);
  plan('numeric', [
    '一共 600 元。\n',
    slider.slice(0, -2),
    { wait: 'partial' },
    slider.slice(-2),
    { wait: 'control' },
    metric,
    compare,
    '按当前人数计算。'
  ]);
  const question = '我们一起出行，怎样分摊开销？';
  await ask(page, question);
  await until('numeric.waiting-partial');
  await view(page).getByText('一共 600 元。', { exact: true }).waitFor();
  assert.equal(await view(page).getByRole('slider').count(), 0);
  const thread = read('numeric.thread');
  assert.equal(thread.ephemeral, true);
  assert.equal(thread.approvalPolicy, 'never');
  assert.deepEqual(thread.environments, []);
  assert.equal(thread.config['mcp_servers.extra.enabled'], false);
  assert.match(thread.developerInstructions, /@ui .*slider/);
  assert.match(thread.developerInstructions, /bars/);
  assert.match(thread.developerInstructions, /dunes/);
  assert.ok(!thread.developerInstructions.includes(question));
  assert.equal(read('numeric.input').input[0].text, question);
  assert.equal(read('numeric.input').effort, 'medium');
  release('numeric', 'partial');
  const range = view(page).getByRole('slider');
  await range.press('ArrowRight');
  assert.equal(await range.inputValue(), '4');
  assert.equal(sent.length, 1);
  release('numeric', 'control');
  await finished(page);
  assert.equal(await view(page).locator('output').innerText(), '150 元');
  assert.equal(await range.evaluate((el) => el === document.activeElement), true);
  assert.equal(await view(page).locator('[data-answer-bar]').count(), 3);
  const ends = await view(page)
    .locator('[data-answer-bar]')
    .evaluateAll((rows) =>
      rows.map((r) => [r.getBoundingClientRect().left, r.getBoundingClientRect().right])
    );
  assert.ok(Math.abs(ends[0][0] - ends[1][1]) < 1);
  assert.equal(ends[2][0], ends[2][1]);
  assert.ok(await view(page).evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  const wire = await page.evaluate(() => window.answerWire);
  assert.doesNotMatch(wire, /PRIVATE|WRONG|ticket|instructions|@ui/);
  const outcomes = wire
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  assert.equal(outcomes[0].status, 'accepted');
  assert.equal(outcomes.at(-1).status, 'completed');
  assert.ok(outcomes.length > 3 && outcomes.length <= 32);
  await page.getByText('回答结构', { exact: true }).click();
  const structure = page.locator('[data-answer] details');
  assert.match(await structure.innerText(), new RegExp('SWP · ' + outcomes.length + ' 条回执'));
  assert.deepEqual(await structure.locator('li code').allTextContents(), [
    'text',
    'slider',
    'metric',
    'bars',
    'text'
  ]);
  await page.getByText('回答结构', { exact: true }).click();
  for (const [i, o] of outcomes.entries()) {
    assert.equal(o.sequence, i);
    assert.deepEqual(o.refs, [sent[0].id]);
    if (i) assert.equal(o.data.version, 'aui/2');
  }
  await button(page, '复制回复').click();
  await button(page, '已复制').waitFor();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(copied, /人数  4 人[\s\S]+150 元[\s\S]+出库  -10 箱/);
  plan('follow', ['合计还是 600 元。']);
  await button(page, '思考程度，标准').click();
  await page.getByRole('menuitemradio', { name: '快速' }).click();
  await ask(page, '总价有变化吗？');
  await until('follow.input');
  await finished(page);
  assert.deepEqual(sent[1].params.history, [{ user: question, assistant: copied }]);
  assert.ok(read('follow.input').input[0].text.includes('150 元'));
  assert.equal(read('follow.input').effort, 'low');
  assert.equal(await view(page).locator('[data-block]').count(), 1);
  await button(page, '新对话').click();
  plan('other', ['新对话。']);
  await button(page, '思考程度，标准').click();
  await page.getByRole('menuitemradio', { name: '深入' }).click();
  await ask(page, '查看示例日历');
  await until('other.input');
  await finished(page);
  assert.equal(read('other.input').input[0].text, '查看示例日历');
  assert.equal(read('other.input').effort, 'high');
  assert.deepEqual(sent[2].params.history, []);
  assert.equal(await page.locator('[data-permission],[data-tool]').count(), 0);
  await page.goto('/chat?demo=visual');
  await page.getByRole('slider').waitFor();
  assert.equal(await page.locator('[data-live]').count(), 0);
  assert.equal(sent.length, 3);
});

test('followups retain late controls when a long answer needs an excerpt', async (t) => {
  const turns = Array.from({ length: 7 }, (_, i) => {
    const stream = sdk.createAnswerStream('past-' + i, {}, sdk.chatAnswerVersion);
    stream.push('上一轮 ' + i);
    if (i === 4) stream.runtime.interrupt('error');
    else if (i === 5) stream.runtime.interrupt();
    else stream.finish();
    return { user: String(i), answer: stream.runtime.snapshot };
  });
  assert.deepEqual(
    sdk.createChatHistory(turns).map((pair) => pair.user),
    ['1', '2', '3', '6']
  );
  const page = await openChat(t);
  const sent = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/__aui/answer')) sent.push(request.postDataJSON());
  });
  const longText = '长'.repeat(2047) + '🐋后文\n';
  plan('long', [
    longText,
    slider,
    metric,
    '@ui {"type":"intervals","id":"slot","label":"示例空档","dataRef":"available"}\n'
  ]);
  await ask(page, longText + '怎样安排？');
  await finished(page);
  await view(page).getByRole('slider').press('ArrowRight');
  await view(page).getByRole('radio').first().press('ArrowDown');
  assert.equal(await view(page).locator('output').innerText(), '150 元');
  assert.equal(sent.length, 1);
  plan('after-long', ['按你的选择。']);
  await ask(page, '我选的是什么？');
  await until('after-long.input');
  await finished(page);
  const pair = sent[1].params.history[0];
  assert.ok(sdk.isChatQuestion(sent[1].params));
  assert.ok(pair.user.length <= 2048 && pair.assistant.length <= 2048);
  assert.equal(pair.user, '长'.repeat(2047));
  assert.ok(pair.assistant.endsWith('…'));
  assert.match(pair.assistant, /人数  4 人/);
  assert.match(pair.assistant, /每人  150 元/);
  assert.match(pair.assistant, /已选 周三 10:00–11:00/);
  assert.ok(read('after-long.input').input[0].text.includes('150 元'));
});

test('live chat rejects foreign requests and isolates failed or stopped actions', async (t) => {
  const page = await openChat(t);
  const body = {
    id: 'chat-' + randomUUID(),
    params: { question: '你好', history: [], assistant: 'standard' }
  };
  const post = (value, source = origin) =>
    fetch(origin + '/__aui/answer', {
      method: 'POST',
      headers: { origin: source, 'content-type': 'application/json', 'x-aui-chat': '2' },
      body: JSON.stringify(value)
    });
  assert.equal((await post(body, 'https://example.invalid')).status, 403);
  assert.equal((await post({ ...body, params: { ...body.params, attachment: {} } })).status, 400);
  assert.equal(
    (await post({ ...body, params: { ...body.params, question: 'x'.repeat(8193) } })).status,
    400
  );
  assert.equal((await post({ ...body, params: { ...body.params, assistant: 'toString' } })).status, 400);
  const calls = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/__aui/answer')) calls.push(r.postDataJSON());
  });
  plan('cancel', ['先收到的文字。\n', slider, { wait: 'end' }, '取消后的文字。']);
  await ask(page, '给我一些建议');
  await view(page).getByRole('slider').waitFor();
  await button(page, '停止回复').click();
  await finished(page, 'stopped');
  await until('cancel.closed');
  release('cancel', 'end');
  assert.ok(await view(page).getByRole('slider').isDisabled());
  assert.match(await view(page).innerText(), /先收到的文字/);
  plan('fail', ['保留这个片段。', { fail: true }]);
  await button(page, '重新回复').click();
  await until('fail.input');
  await finished(page, 'error');
  assert.match(await view(page).innerText(), /保留这个片段[\s\S]+模型生成中断/);
  assert.doesNotMatch(await page.locator('main').innerText(), /PRIVATE|取消后的文字/);
  plan('tools', [], { tools: true });
  await button(page, '重新回复').click();
  await until('tools.closed');
  await finished(page, 'error');
  assert.equal(existsSync(file('tools.input')), false);
  plan('approval', [{ tool: true }]);
  await button(page, '重新回复').click();
  await until('approval.input');
  await finished(page, 'error');
  assert.equal(await page.locator('[data-permission]').count(), 0);
  await page.route(
    '**/__aui/answer',
    (route) => route.fulfill({ contentType: 'application/x-ndjson', body: '' }),
    { times: 1 }
  );
  await button(page, '重新回复').click();
  await view(page)
    .getByText(/未收到最终结果/)
    .waitFor();
  assert.equal(calls.length, 5);
  plan('retry', ['恢复成功。']);
  await button(page, '重新回复').click();
  await until('retry.input');
  await finished(page);
  assert.match(await view(page).innerText(), /恢复成功/);
  assert.equal(calls.length, 6);
  assert.equal(new Set(calls.map((c) => c.id)).size, 6);
  assert.ok(calls.every((c) => c.params.history.length === 0));
  plan('close', ['下一轮。', { wait: 'open' }]);
  await ask(page, '继续');
  await until('close.waiting-open');
  await page.goto('/docs');
  await until('close.closed');
});

test('new answer fragments animate without replaying controls or blocking input', async (t) => {
  const page = await openChat(t, { motion: true });
  await page.evaluate(() => {
    window.entries = [];
    const play = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      const animation = play.call(this, frames, options);
      if (this.closest('[data-aui-answer]'))
        window.entries.push({
          type: this.dataset.block ?? (this.matches('.curve') ? 'curve' : 'bar'),
          duration: animation.effect.getTiming().duration
        });
      return animation;
    };
    document.addEventListener('animationstart', (event) => {
      if (event.target.closest('[data-block=text]') && event.target.tagName === 'SPAN')
        window.entries.push({ type: 'ink' });
    });
  });
  plan('motion', [
    '测试',
    { wait: 'first' },
    '新增文字和 🐋。\n',
    slider,
    { wait: 'slider' },
    plot,
    metric,
    compare,
    { wait: 'last' },
    '最后一句。'
  ]);
  await ask(page, '测试流式交互');
  await until('motion.waiting-first');
  await view(page).getByText('测试', { exact: true }).waitFor();
  release('motion', 'first');
  const control = view(page).getByRole('slider');
  await control.waitFor();
  await page.waitForFunction(() => window.entries.some((e) => e.type === 'ink'));
  await control.press('ArrowRight');
  await control.evaluate((node) => (window.originalControl = node));
  release('motion', 'slider');
  await view(page).locator('[data-answer-bar]').first().waitFor();
  assert.equal(
    await control.evaluate((node) => node === window.originalControl && node === document.activeElement),
    true
  );
  assert.match(await view(page).innerText(), /测试新增文字和 🐋。/);
  assert.equal(await view(page).locator('output').innerText(), '150 元');
  const entries = await page.evaluate(() => window.entries);
  assert.equal(entries.filter((e) => e.type === 'text').length, 1);
  assert.equal(entries.filter((e) => e.type === 'slider').length, 1);
  assert.ok(entries.some((e) => e.type === 'curve' && e.duration > 100));
  assert.equal(entries.filter((e) => e.type === 'bar').length, 3);
  await button(page, '暂停动效').click();
  const running = () => view(page).evaluate((el) => el.getAnimations({ subtree: true }).length);
  assert.equal(await running(), 0);
  const atPause = await page.evaluate(() => window.entries.length);
  release('motion', 'last');
  await finished(page);
  assert.ok((await view(page).innerText()).includes('最后一句。'));
  await button(page, '播放动效').click();
  await button(page, '新对话').click();
  await button(page, '历史对话').click();
  await page.locator('#history button').first().click();
  assert.equal(await view(page).getByRole('slider').inputValue(), '4');
  assert.equal(await page.evaluate(() => window.entries.length), atPause);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await button(page, '播放动效').waitFor();
  plan('quiet', ['静止。\n', slider, metric, plot, { wait: 'stop' }]);
  await ask(page, '减少动态');
  await view(page).locator('.curve').waitFor();
  assert.equal(await running(), 0);
  await control.press('ArrowRight');
  assert.equal(await view(page).locator('output').innerText(), '150 元');
  await button(page, '停止回复').click();
  await finished(page, 'stopped');
  assert.equal(await running(), 0);
  await until('quiet.closed');
});
