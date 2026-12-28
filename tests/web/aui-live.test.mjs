import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, fork } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { chatSettings } from '../../aui/live/http.mjs';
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
  sdk = await import(pathToFileURL(resolve(cwd, 'dist/interactive/index.js')));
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

function launch(bin, prewarm, textFirst = false, entry = 'tests/live.mjs') {
  // No CLI is installed in this test path. The model endpoint is an isolated SSE peer.
  symlinkSync(process.execPath, join(bin, 'node'));
  symlinkSync(execFileSync('which', ['uv'], { encoding: 'utf8' }).trim(), join(bin, 'uv'));
  return fork(entry, {
    cwd,
    env: {
      ...process.env,
      STAR_SWP_WORKSPACE: root,
      PATH: bin,
      AUI_CHAT_PROVIDER: undefined,
      AUI_CHAT_MODEL: prewarm === undefined ? undefined : 'aui-offline-test',
      AUI_CHAT_OFFLINE: '0',
      AUI_CHAT_PREWARM: prewarm === undefined ? undefined : prewarm ? '1' : '0',
      AUI_CHAT_TEXT_FIRST: prewarm === undefined ? undefined : textFirst ? '1' : '0',
      OPENAI_API_KEY: 'offline-only-test-value',
      TMPDIR: bin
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

async function openChat(
  t,
  { motion = false, width = 940, url, debug = true, model = 'aui-offline-test' } = {}
) {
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
  await page.goto(debug ? '/chat?mode=debug' : '/chat');
  if (debug) await button(page, motion ? '暂停动效' : '播放动效').waitFor();
  else await page.locator('[data-mode="release"]').waitFor();
  // The toolbar is server-rendered. Wait for the live input's own mount
  // before typing, including in browsers that can locate an inert textarea.
  await page.locator('[data-composer] textarea:not([inert] *)').waitFor();
  assert.equal(await page.locator('[data-live]').getAttribute('data-live'), model);
  return page;
}

const button = (page, name) => page.getByRole('button', { name, exact: true });
const view = (page) => page.locator('[data-answer]').last().locator('[data-aui-interactive]');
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
  assert.ok(await button(page, '发送消息').isEnabled(), 'The draft must be ready before Enter');
  await composer(page).press('Enter');
}
const finished = async (page, status = 'complete') =>
  page.locator('[data-answer]').last().locator(`[data-aui-interactive="${status}"]`).waitFor();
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
  assert.throws(() => new sdk.InteractiveRuntime(id, {}, 'aui/99'), /version/);
  assert.throws(() => new sdk.StreamingCompiler(id, 'aui/99'), /version/);
  const old = sdk.createInteractiveStream(id);
  old.push(compare);
  old.finish();
  assert.deepEqual(
    old.runtime.snapshot.items.map((item) => item.type),
    ['notice']
  );
  const stream = sdk.createInteractiveStream(id, {}, sdk.chatVersion);
  for (const char of compare) stream.push(char);
  assert.deepEqual(stream.runtime.snapshot.items, [bars]);
  assert.equal(stream.runtime.snapshot.text, '库存变化\n入库  20 箱\n出库  -10 箱\n调整  0 箱');
  stream.push(slider + metric);
  stream.runtime.input('n', 7);
  assert.equal(stream.runtime.snapshot.items.at(-1).display, '≈ 85.7143 元');
  assert.ok(stream.runtime.snapshot.text.endsWith('≈ 85.7143 元'));
  stream.runtime.input('n', 6);
  assert.equal(stream.runtime.snapshot.items.at(-1).display, '100 元');
  const compiler = new sdk.StreamingCompiler(id, sdk.chatVersion);
  const frame = compiler.push(compare);
  assert.equal(frame.version, 'aui/2');
  assert.equal(new sdk.InteractiveRuntime(id).receive(frame), false);
  const live = new sdk.InteractiveRuntime(id, {}, sdk.chatVersion);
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
    const bad = new sdk.StreamingCompiler(id, sdk.chatVersion);
    assert.equal(bad.push('@ui ' + JSON.stringify(invalid) + '\n').blocks[0].type, 'notice');
  }
  const mutable = structuredClone(frame);
  assert.equal(live.receive(mutable), true);
  mutable.blocks[0].items[0].value = 0;
  assert.equal(live.snapshot.items[0].items[0].value, 20);
  const example = sdk.createInteractivePrompt({}, sdk.chatVersion).split('示例输出\n')[1];
  const exampleStream = sdk.createInteractiveStream(id, {}, sdk.chatVersion);
  exampleStream.push(example);
  exampleStream.finish();
  assert.ok(exampleStream.runtime.snapshot.items.some((item) => item.type === 'bars'));
  assert.ok(!exampleStream.runtime.snapshot.items.some((item) => item.type === 'notice'));
  assert.ok(!sdk.createInteractivePrompt().includes('bars'));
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
    sdk.hasUIContent([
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
  await sdk.streamFrames(
    {
      id: 'first-glyph',
      signal: new AbortController().signal,
      running: (frame) => progress.push(frame)
    },
    chunks(),
    sdk.chatVersion
  );

  plan('hello', ['  ', '你', { wait: 'first' }, '好'], { holdHeaders: true });
  await page.evaluate(() => {
    window.beforeSend = performance.now();
  });
  await ask(page, '问候甲');
  await until('hello.waiting-headers');
  assert.deepEqual(events('turn'), [standby]);
  assert.equal(await view(page).locator('[data-first-content]').count(), 0);
  release('hello', 'headers');
  await until('hello.waiting-first');
  assert.equal(read('hello.pid'), standby);
  assert.match(read('hello.body').input[0].content, /@ui .*slider/);
  assert.equal(read('hello.body').input[0].content.includes('问候甲'), false);
  assert.equal(read('hello.body').input.at(-1).content, '问候甲');
  await view(page).getByText('你', { exact: true }).waitFor();
  const firstSeenBy = await page.evaluate(() => Math.ceil(performance.now() - window.beforeSend));
  assert.equal(await view(page).getAttribute('data-aui-interactive'), 'streaming');
  for (let i = 0; i < 500 && events('prepared').length < 2; i++) await delay(10);
  const prepared = events('prepared');
  assert.equal(prepared.length, 2);
  // A second tab can finish while the first one is waiting for more tokens.
  plan('parallel', ['@ui {"type":"unknown"}\n', { wait: 'notice' }, slider]);
  await ask(other, '问候乙');
  await until('parallel.waiting-notice');
  assert.equal(read('parallel.pid'), prepared[1]);
  assert.notEqual(read('parallel.pid'), standby);
  assert.equal(read('parallel.body').input.at(-1).content, '问候乙');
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
      'agentMs',
      'apiHeadersMs',
      'apiStatus',
      'backendMs',
      'connectionReused',
      'contentMs',
      'deltaMs',
      'endMs',
      'readyForMs',
      'sentMs',
      'standbyHit',
      'swpReadyForMs',
      'turnMs'
    ]);
    const { standbyHit, connectionReused, ...stages } = times;
    assert.equal(typeof connectionReused, 'boolean');
    assert.equal(standbyHit, true);
    assert.ok(Object.values(stages).every(Number.isSafeInteger));
    assert.ok(times.backendMs <= times.agentMs && times.agentMs <= times.turnMs);
    assert.ok(times.turnMs <= times.sentMs && times.sentMs <= times.apiHeadersMs);
    assert.ok(times.apiHeadersMs <= times.deltaMs);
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
  const child = launch(dir, true);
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
  await page.getByText('Star Model · aui-offline-test · Responses · SWP', { exact: true }).waitFor();
  await until('warm', dir);
  assert.ok(!existsSync(state('requests')));
  const browserRequests = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/__aui/interactive')) browserRequests.push(r.postDataJSON());
  });
  await watchAnswerWire(page);
  script('first', ['分摊费用。\n', slider, null, metric]);
  await ask(page, '结伴出游，费用怎么算？');
  await until('first.paused', dir);
  const range = view(page).getByRole('slider');
  await range.press('ArrowRight');
  assert.equal(await view(page).getAttribute('data-aui-interactive'), 'streaming');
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
  assert.equal(readFileSync(state('phases'), 'utf8').match(/ turn\n/g).length, 4);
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
  async function askCold(revision = '2') {
    const result = await fetch(url + '/__aui/interactive', {
      method: 'POST',
      headers: { origin: url, 'content-type': 'application/json', 'x-aui-chat': revision },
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
  assert.equal(retry.at(-1).data.version, 'aui/2');
  assert.deepEqual(
    readFileSync(join(dir, 'phases'), 'utf8')
      .trim()
      .split('\n')
      .map((line) => line.split(' ')[1]),
    ['prepared', 'turn', 'closed']
  );
  writeFileSync(
    join(dir, 'plan.json'),
    JSON.stringify({ key: 'legacy', steps: ['@app 图\n', 'circle(20,20,10);\n@end\n'] })
  );
  const legacy = await askCold('3');
  assert.equal(legacy.at(-1).status, 'completed');
  assert.equal(legacy.at(-1).data.version, 'aui/3');
  assert.ok(
    legacy
      .slice(1)
      .flatMap((r) => r.data.blocks)
      .some((b) => b.type === 'app')
  );
});

test('live chat streams model choices through SWP and scopes followups', async (t) => {
  const page = await openChat(t, { width: 360 });
  const sent = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/__aui/interactive')) sent.push(r.postDataJSON());
  });
  await button(page, '用一张能调节的图解释正弦波').click();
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
  const request = read('numeric.body');
  assert.equal(request.store, false);
  assert.equal(request.tools, undefined);
  assert.equal(request.previous_response_id, undefined);
  assert.equal(request.conversation, undefined);
  const instructions = request.input[0].content;
  assert.match(instructions, /@ui .*slider/);
  assert.match(instructions, /bars/);
  assert.match(instructions, /dunes/);
  assert.ok(!instructions.includes(question));
  assert.equal(read('numeric.body').input.at(-1).content, question);
  assert.equal(read('numeric.body').reasoning.effort, 'medium');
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
    if (i) assert.equal(o.data.version, 'aui/4');
  }
  await button(page, '复制回复').click();
  await button(page, '已复制').waitFor();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(copied, /人数  4 人[\s\S]+150 元[\s\S]+出库  -10 箱/);
  plan('follow', ['合计还是 600 元。']);
  await button(page, '思考程度，标准').click();
  await page.getByRole('menuitemradio', { name: '快速' }).click();
  await ask(page, '总价有变化吗？');
  await until('follow.body');
  await finished(page);
  assert.deepEqual(sent[1].params.history, [{ user: question, assistant: copied }]);
  assert.ok(read('follow.body').input.at(-2).content.includes('150 元'));
  assert.equal(read('follow.body').reasoning.effort, 'low');
  assert.equal(await view(page).locator('[data-block]').count(), 1);
  await button(page, '新对话').click();
  plan('other', ['新对话。']);
  await button(page, '思考程度，标准').click();
  await page.getByRole('menuitemradio', { name: '深入' }).click();
  await ask(page, '查看示例日历');
  await until('other.body');
  await finished(page);
  assert.equal(read('other.body').input.at(-1).content, '查看示例日历');
  assert.equal(read('other.body').reasoning.effort, 'high');
  assert.deepEqual(sent[2].params.history, []);
  assert.equal(await page.locator('[data-permission],[data-tool]').count(), 0);
  await page.goto('/chat?demo=visual');
  await page.getByRole('slider').waitFor();
  assert.equal(await page.locator('[data-live]').count(), 0);
  assert.equal(sent.length, 3);
});

test('ChatComposer isolates live text from offline attachment demos', async (t) => {
  const page = await openChat(t, { width: 390 });
  const sent = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/__aui/interactive')) sent.push(request.postDataJSON());
  });
  const form = page.locator('[data-composer]');
  await composer(page).evaluate((field) => {
    const incoming = new DataTransfer();
    incoming.items.add(new File(['draft'], 'draft.txt', { type: 'text/plain' }));
    field.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, clipboardData: incoming }));
    field.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: incoming }));
  });
  await composer(page).fill('a'.repeat(8193));
  await composer(page).press('Enter');
  await form.getByRole('alert').filter({ hasText: '8192' }).waitFor();
  assert.equal(await form.locator('input[type=file], [data-file]').count(), 0);
  assert.deepEqual(sent, []);
  plan('composer-live', ['这是回复。', { wait: 'end' }, '完成。']);
  await ask(page, '用文字回答。');
  await until('composer-live.waiting-end');
  await page.locator('[data-answer] [data-motif][data-state=streaming]').waitFor();
  assert.equal(sent.length, 1);
  assert.deepEqual(Object.keys(sent[0].params).sort(), ['assistant', 'history', 'question']);
  assert.equal(sent[0].params.question, '用文字回答。');
  release('composer-live', 'end');
  await finished(page);
  await page.locator('[data-answer] [data-motif][data-state=default]').waitFor();

  await page.goto('/chat?demo=upload');
  await form.locator('li[data-file="排期.csv"]').getByText('上传失败').waitFor();
  assert.equal(await page.locator('[data-live]').count(), 0);
  assert.equal(await form.locator('li[data-file]').count(), 3);
  await button(form, '重试上传 排期.csv').click();
  await composer(page).fill('整理这些附件');
  await button(form, '发送消息').click();
  await page.getByRole('group', { name: '消息附件' }).waitFor();
  await page
    .getByText(/文件保留在当前页面/)
    .first()
    .waitFor();
  assert.equal(sent.length, 1);
});

test('followups retain late controls when a long answer needs an excerpt', async (t) => {
  const turns = Array.from({ length: 7 }, (_, i) => {
    const stream = sdk.createInteractiveStream('past-' + i, {}, sdk.chatVersion);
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
    if (request.url().endsWith('/__aui/interactive')) sent.push(request.postDataJSON());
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
  await until('after-long.body');
  await finished(page);
  const pair = sent[1].params.history[0];
  assert.ok(sdk.isChatQuestion(sent[1].params));
  assert.ok(pair.user.length <= 2048 && pair.assistant.length <= 2048);
  assert.equal(pair.user, '长'.repeat(2047));
  assert.ok(pair.assistant.endsWith('…'));
  assert.match(pair.assistant, /人数  4 人/);
  assert.match(pair.assistant, /每人  150 元/);
  assert.match(pair.assistant, /已选 周三 10:00–11:00/);
  assert.ok(read('after-long.body').input.at(-2).content.includes('150 元'));
});

test('live chat rejects foreign requests and isolates failed or stopped actions', async (t) => {
  const page = await openChat(t);
  const body = {
    id: 'chat-' + randomUUID(),
    params: { question: '你好', history: [], assistant: 'standard' }
  };
  const post = (value, source = origin) =>
    fetch(origin + '/__aui/interactive', {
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
    if (r.url().endsWith('/__aui/interactive')) calls.push(r.postDataJSON());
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
  await until('fail.body');
  await finished(page, 'error');
  assert.match(await view(page).innerText(), /保留这个片段[\s\S]+模型生成中断/);
  assert.doesNotMatch(await page.locator('main').innerText(), /PRIVATE|取消后的文字/);
  plan('tools', [{ tool: 'function_call' }]);
  await button(page, '重新回复').click();
  await until('tools.closed');
  await finished(page, 'error');
  assert.equal(read('tools.body').tools, undefined);
  assert.equal(await page.locator('[data-permission]').count(), 0);
  plan('approval', [{ tool: 'mcp_approval_request' }]);
  await button(page, '重新回复').click();
  await until('approval.body');
  await finished(page, 'error');
  assert.equal(await page.locator('[data-permission]').count(), 0);
  await page.route(
    '**/__aui/interactive',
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
  await until('retry.body');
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
  // The header label may already match before hydration. Empty SSR fields must
  // not consume an early Enter as a newline, including without reduced motion.
  const html = await (await page.request.get('/chat')).text();
  assert.ok(
    await page.evaluate((markup) => {
      const firstPaint = new DOMParser().parseFromString(markup, 'text/html');
      return !!firstPaint.querySelector('[data-composer] textarea')?.closest('[inert]');
    }, html)
  );
  await composer(page).waitFor();
  assert.ok(await composer(page).isEditable());
  await page.evaluate(() => {
    window.entries = [];
    const play = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      const animation = play.call(this, frames, options);
      if (this.closest('[data-aui-interactive]'))
        window.entries.push({
          type: this.dataset.block ?? (this.matches('.curve') ? 'curve' : 'bar'),
          duration: animation.effect.getTiming().duration,
          opacity: animation.effect.getKeyframes()[0].opacity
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
  assert.equal(Number(entries.find((e) => e.type === 'text').opacity), 1);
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
  await page.locator('#history .sessions button').first().click();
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

const drawing = [
  's.x ??= 100;',
  'if(e.type==="drag") s.x += e.dx;',
  'if (button("add","加十")) s.x += 10;',
  's.r = slider("size","尺寸",1,10,1,s.r ?? 3);',
  'circle(s.x,140,s.r,"accent");',
  'metric("横坐标", Math.round(s.x));',
  's.privateValue="LOCAL_ONLY";'
].join('\n');
const program = (source) => '@app 标记点\n' + source + '\n@end\n';

test('program frames commit only on closure and never cross versions', () => {
  const id = 'composition';
  const version = sdk.programVersion;
  assert.equal(version, 'aui/3');
  const prompt = sdk.createInteractivePrompt({}, version);
  assert.match(prompt, /@app /);
  assert.ok(!sdk.createChatInstructions().includes('@app '));
  assert.ok(sdk.createChatInstructions({}, version).includes('@app '));
  assert.equal(sdk.createChatTool(() => []).spec.revision, '2');
  assert.equal(sdk.createChatTool(() => [], undefined, version).spec.revision, '3');
  const raw = '开头🎯\n' + slider + program(drawing) + metric + '尾声';
  const compile = (parts, status) => {
    const r = sdk.createInteractiveStream(id, {}, version);
    for (const part of parts) r.push(part);
    assert.ok(r.finish(status));
    return r.runtime.snapshot;
  };
  const one = compile([raw]);
  assert.deepEqual(
    one.items.map((x) => x.type),
    ['text', 'slider', 'app', 'metric', 'text']
  );
  assert.match(one.text, /开头🎯[\s\S]*标记点[\s\S]*尾声/);
  assert.doesNotMatch(one.text, /circle|LOCAL_ONLY|@app/);
  for (let i = 0; i < raw.length; i++)
    assert.deepEqual(compile([raw.slice(0, i), raw.slice(i)]).items, one.items);
  assert.deepEqual(compile(raw.split('')).items, one.items);
  assert.deepEqual(compile([raw.replaceAll('\n', '\r\n')]).items[2], one.items[2]);
  const code = '~~~js\n' + program(drawing) + '~~~\n';
  assert.equal(compile([code]).text, code);
  const partial = sdk.createInteractiveStream(id, {}, version);
  partial.push('@app 标记点\n' + drawing + '\n@en');
  assert.deepEqual(partial.runtime.snapshot.items, [{ type: 'building', label: '标记点' }]);
  assert.equal(sdk.hasUIContent(partial.runtime.snapshot.items), false);
  partial.runtime.interrupt();
  assert.equal(partial.runtime.snapshot.items[0].type, 'notice');
  assert.equal(partial.push('d\n'), false);
  for (const status of ['complete', 'stopped', 'error']) {
    const snapshot = compile(['前\n@app 图\nsecret\n' + slider], status);
    assert.deepEqual(
      snapshot.items.map((x) => x.type),
      ['text', 'notice']
    );
    assert.doesNotMatch(snapshot.text, /secret|@ui/);
  }
  for (const bad of [program(' '), program('x'.repeat(16384)), '@app \nsecret\n@end\n']) {
    const answer = compile([bad + '后']);
    assert.deepEqual(
      answer.items.map((x) => x.type),
      ['notice', 'text']
    );
    assert.ok(answer.text.endsWith('后'));
  }
  assert.deepEqual(
    compile([program(drawing) + program(drawing)]).items.map((x) => x.type),
    ['app', 'notice']
  );
  const app = one.items[2];
  const start = { type: 'building', label: app.label };
  const frame = { version, answerId: id, revision: 1, status: 'streaming', blocks: [start] };
  for (const legacy of [sdk.baseVersion, sdk.chatVersion]) {
    const old = new sdk.InteractiveRuntime(id, {}, legacy);
    assert.equal(old.receive({ ...frame, version: legacy }), false);
    assert.equal(old.receive({ ...frame, version: legacy, blocks: [app] }), false);
    assert.equal(old.receive(frame), false);
    const literal = sdk.createInteractiveStream(id, {}, legacy);
    literal.push(program(drawing));
    literal.finish();
    assert.equal(literal.runtime.snapshot.items[0].type, 'text');
  }
  const runtime = new sdk.InteractiveRuntime(id, {}, version);
  for (const blocks of [
    [app],
    [start, { ...app, label: 'other' }],
    [start, { ...app, url: 'https://example.invalid' }],
    [start, { ...app, source: 'a'.repeat(16385) }],
    [start, { type: 'text', text: 'spoof' }],
    [start, app, start, app]
  ])
    assert.equal(runtime.receive({ ...frame, blocks }), false);
  assert.equal(runtime.receive({ ...frame, status: 'complete' }), false);
  assert.ok(runtime.receive(frame));
  assert.equal(runtime.receive({ ...frame, revision: 2, blocks: [], status: 'complete' }), false);
  assert.ok(runtime.receive({ ...frame, revision: 2, blocks: [app], status: 'complete' }));
  assert.equal(runtime.updateProgramSummary('x'.repeat(1025)), false);
  assert.ok(runtime.updateProgramSummary('动作 2'));
  assert.equal(runtime.snapshot.revision, 2);
  assert.equal(runtime.snapshot.text, '[交互] 标记点\n动作 2');
});

test('isolated program computations bound output and keep capabilities private', async () => {
  // Exercise the worker's isolated VM without a browser context or user data.
  const { runProgram } = await import(pathToFileURL(resolve(cwd, 'dist/interactive/runtime/vm.js')));
  const run = (source, state = '{}', event = { type: 'init' }) => runProgram({ source, event, state });
  const seen = await run(
    'metric("环境",[typeof fetch,typeof document,typeof process,typeof postMessage,typeof localStorage,typeof Worker].join(","));'
  );
  assert.equal(seen.metrics[0].value, Array(6).fill('undefined').join(','));
  await run('globalThis.changed=7; metric("局部",changed)');
  assert.equal((await run('metric("隔离",typeof changed)')).metrics[0].value, 'undefined');
  for (const source of [
    'while (true) {}',
    'new Array(10000000).fill(1)',
    'fetch("https://example.invalid")',
    'text(1,1,"X","url(https://example.invalid)")',
    'line(0,0,NaN,42)',
    'circle(0,0,2,"accent");s.huge="X".repeat(17000)',
    'for(let i=0;i<1050;i++)line(1,2,3,4)',
    'button("a","一");button("a","二")',
    'slider("a","数",0,3,0,0)',
    'poly(Array(5001).fill([1,2]))',
    'add("foreignObject","html")'
  ])
    await assert.rejects(run(source));
  const model =
    'const P=orbit(240,150,90,0,0);let v=unit([3,4,0]);let p=P(v);circle(p[0],p[1],5,"blue");metric("长",Math.hypot(...v))';
  const first = await run(model);
  assert.equal(first.shapes[0].x, 294);
  assert.equal(first.metrics[0].value, '1');
  const next = await run(model, first.state, { type: 'drag', dx: 120, dy: 40, x: 30, y: 40 });
  assert.notEqual(next.shapes[0].x, first.shapes[0].x);
  assert.equal(next.metrics[0].value, '1');
  const sketch = sdk.createInteractivePrompt({}, sdk.programVersion).split('格式示例\n').at(-1);
  const example = sdk.createInteractiveStream('scene', {}, sdk.programVersion);
  example.push(sketch);
  example.finish();
  assert.equal((await run(example.runtime.snapshot.items[0].source)).metrics[0].value, '270');
});

test('programs stream over SWP and report only visible readings on followup', async (t) => {
  const page = await openChat(t, { width: 390 });
  const sent = [],
    unexpected = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/__aui/interactive')) sent.push(r.postDataJSON());
    if (!r.url().startsWith(origin + '/')) unexpected.push(r.url());
  });
  await watchAnswerWire(page);
  plan('sketch', [
    '先调节。\n',
    slider,
    '@ap',
    'p 标记点\n',
    drawing,
    { wait: 'body' },
    '\n@end\n',
    { wait: 'finished' },
    metric,
    '好了。'
  ]);
  await ask(page, '画一幅可以移动标记的图。');
  await until('sketch.waiting-body');
  const row = view(page);
  await row.locator('[data-block="building"]').waitFor();
  assert.equal(await row.locator('[data-program]').count(), 0);
  assert.doesNotMatch(await row.innerText(), /LOCAL_ONLY|circle|@app/);
  await row.getByRole('slider').press('ArrowRight');
  release('sketch', 'body');
  await until('sketch.waiting-finished');
  const scene = row.locator('[data-program="ready"]');
  await scene.waitFor();
  assert.equal(await row.getAttribute('data-aui-interactive'), 'streaming');
  assert.equal(await scene.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), true);
  const x = async (value) => scene.getByText(String(value), { exact: true }).first().waitFor();
  await x(100);
  await button(scene, '加十').click();
  await x(110);
  const stage = scene.getByRole('button', { name: /方向键/ });
  await stage.press('ArrowRight');
  await x(116);
  await stage.scrollIntoViewIfNeeded();
  const box = await stage.boundingBox();
  await page.mouse.move(box.x + box.width / 3, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height / 2, { steps: 9 });
  await page.mouse.up();
  // 116 + (0.6 - 1/3) * 480. Coalescing cannot lose the tail of the drag.
  await x(244);
  await scene.getByRole('slider').press('End');
  await scene.locator('ellipse[rx="10"]').waitFor();
  await button(scene, '放大交互图').click();
  const big = page.getByRole('dialog', { name: '标记点' });
  await big.waitFor();
  const before = Number(await big.locator('dd').innerText());
  await button(big, '加十').click();
  await big.getByText(String(before + 10), { exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await big.waitFor({ state: 'hidden' });
  await x(before + 10);
  release('sketch', 'finished');
  await finished(page);
  await row.getByText('150 元', { exact: true }).waitFor();
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1),
    true
  );
  const frames = (await page.evaluate(() => window.answerWire)).trim().split('\n').map(JSON.parse);
  const blocks = frames.flatMap((o) => o.data?.blocks ?? []);
  assert.deepEqual(
    blocks.map((b) => b.type),
    ['text', 'slider', 'building', 'app', 'metric', 'text']
  );
  assert.equal(blocks[3].source, drawing + '\n');
  assert.ok(frames.slice(1).every((o, i) => o.data.version === 'aui/4' && o.data.revision === i + 1));
  assert.match(read('sketch.body').input[0].content, /@app /);
  assert.equal(sent.length, 1);
  await button(page, '新对话').click();
  await button(page, '历史对话').click();
  await page.locator('#history .sessions button').first().click();
  await x(before + 10);
  await button(page, '复制回复').click();
  await button(page, '已复制').waitFor();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  assert.ok(copied.includes('横坐标  ' + (before + 10)));
  assert.match(copied, /尺寸  10/);
  assert.doesNotMatch(copied, /LOCAL_ONLY|circle|@app|privateValue/);
  plan('readback', ['已收到读数。']);
  await ask(page, '我调到了多少？');
  await finished(page);
  assert.equal(sent.length, 2);
  assert.equal(sent[1].params.history[0].assistant, copied);
  assert.deepEqual(unexpected, []);
});

test('program errors stay local and stop freezes controls and animated time', async (t) => {
  const page = await openChat(t);
  const seen = [];
  page.on('request', (r) => {
    if (!r.url().startsWith(origin + '/')) seen.push(r.url());
  });
  const denied = [
    'fetch("https://example.invalid/")',
    'circle(4,5,1,"url(https://example.invalid/paint)")',
    'while(true){}'
  ];
  for (const [i, source] of denied.entries()) {
    plan('bad-app-' + i, ['之前。\n', program(source), '之后。']);
    await ask(page, '检查隔离');
    await finished(page);
    await view(page).locator('[data-program="failed"]').waitFor();
    const text = await view(page).innerText();
    assert.match(text, /之前。[\s\S]*无法运行[\s\S]*之后。/);
    assert.doesNotMatch(text, /fetch|example.invalid|while/);
  }
  assert.deepEqual(seen, []);
  const animate =
    's.n ??= 0; if(button("go","推进") || e.type==="tick")s.n++; metric("次数",s.n); animate();';
  plan('animate-app', ['示意图。\n', program(animate), { wait: 'freeze' }]);
  await ask(page, '看一个动态演示');
  const app = view(page).locator('[data-program="ready"]');
  await app.waitFor();
  await delay(150);
  assert.equal(await app.locator('dd').innerText(), '0');
  await button(app, '推进').click();
  await app.getByText('1', { exact: true }).waitFor();
  await button(page, '播放动效').click();
  await page.waitForFunction(
    () => Number(document.querySelector('[data-program="ready"] dd')?.textContent) > 1
  );
  await button(page, '停止回复').click();
  await finished(page, 'stopped');
  release('animate-app', 'freeze');
  const frozen = await app.locator('dd').innerText();
  await delay(180);
  assert.equal(await app.locator('dd').innerText(), frozen);
  assert.ok(await button(app, '推进').isDisabled());
  plan('new-app', [program(drawing)]);
  await button(page, '重新回复').click();
  await until('new-app.body');
  await finished(page);
  await app.getByText('100', { exact: true }).waitFor();
  await button(app, '加十').click();
  await app.getByText('110', { exact: true }).waitFor();
  await button(app, '重置交互图').click();
  await app.getByText('100', { exact: true }).waitFor();
});

async function textFirstHost(t) {
  const dir = mkdtempSync(file('text-first-'));
  const state = (name) => join(dir, name);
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
  const page = await openChat(t, { url: await address(child), motion: true });
  await page.getByText('文字先行 · 每轮最多两次推理').waitFor();
  await until('warm', dir);
  const requests = () =>
    existsSync(state('requests'))
      ? readFileSync(state('requests'), 'utf8').trim().split('\n').length
      : 0;
  assert.equal(requests(), 0);
  const actions = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/__aui/interactive')) actions.push(r.postDataJSON());
  });
  return {
    page,
    stats,
    actions,
    requests,
    plan: (spec) => writeFileSync(state('plan.json'), JSON.stringify(spec)),
    paused: (key) => until(key + '.paused', dir),
    resume: (key) => writeFileSync(state(key + '.resume'), ''),
    body: (key) => JSON.parse(readFileSync(state(key + '.body'), 'utf8'))
  };
}

test('text first overlaps explanation and full generation in one SWP action', async (t) => {
  const { page, stats, actions, requests, plan, paused, resume, body } = await textFirstHost(t);
  await watchAnswerWire(page);
  plan({ key: 'hello', steps: [' ', '=', ' 你好！\n'] });
  await ask(page, '问好');
  await finished(page);
  assert.equal(requests(), 1);
  assert.equal(await view(page).locator('.text').innerText(), '你好！');
  await page.evaluate(() => {
    window.stages = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      if (this.closest('[data-program]')) window.stages.push(options.delay);
      return animate.call(this, frames, options);
    };
  });
  await button(page, '思考程度，标准').click();
  await page.getByRole('menuitemradio', { name: '深入' }).click();
  const key = 'opening';
  plan({
    key,
    steps: [
      '+',
      { barrier: 'marker' },
      '横',
      { barrier: 'character' },
      '坐标决定水平位置。\r\n',
      null,
      '向右移动时数值增加。'
    ],
    next: {
      key: 'continuation',
      steps: [slider, '@app 标记点\n', null, drawing + '\n@end\n', { barrier: 'tail' }, metric]
    }
  });
  await ask(page, '请画一个可以拖动的点');
  await paused('marker');
  assert.equal(await page.locator('[data-first-content]').count(), 1);
  resume('marker');
  await paused('character');
  const row = view(page);
  await row.getByText('横', { exact: true }).waitFor();
  assert.equal(
    await row
      .locator('[data-block="text"] .text')
      .evaluate((el) => getComputedStyle(el, '::after').content),
    'none',
    'Streaming AUI prose must stay free of a trailing cursor'
  );
  assert.equal(await row.getAttribute('data-aui-interactive'), 'streaming');
  assert.equal(requests(), 2);
  resume('character');
  await paused(key);
  await paused('continuation');
  assert.equal(requests(), 3);
  assert.equal(await row.locator('input').count(), 0);
  const lead = body(key);
  const next = body('continuation');
  assert.equal(lead.reasoning.effort, 'none');
  assert.equal(next.reasoning.effort, 'high');
  assert.equal(lead.model, next.model);
  assert.deepEqual(lead.input.slice(1, -1), next.input.slice(1, -1));
  assert.equal(next.input[2].content, '你好！');
  assert.deepEqual(JSON.parse(next.input.at(-1).content), {
    question: '请画一个可以拖动的点',
    opening: '横坐标决定水平位置。'
  });
  assert.match(next.input[0].content, /@app /);
  assert.match(next.input[0].content, /@ui .*slider/);
  assert.doesNotMatch(next.input[0].content, /横坐标决定|请画一个/);
  resume(key);
  await row.locator('[data-block=building]').waitFor();
  assert.match(await row.innerText(), /横坐标决定水平位置。[\s\S]*向右移动时数值增加。/);
  assert.equal(await row.locator('[data-program]').count(), 0);
  const original = row.getByRole('slider', { name: '人数' });
  await original.press('ArrowRight');
  resume('continuation');
  await paused('tail');
  const app = row.locator('[data-program=ready]');
  await app.waitFor();
  assert.equal(await original.evaluate((n) => document.activeElement === n), true);
  assert.deepEqual(await page.evaluate(() => window.stages), [0, 75, 150]);
  await button(app, '加十').click();
  await app.getByText('110', { exact: true }).waitFor();
  await button(page, '暂停动效').click();
  assert.equal(await row.evaluate((n) => n.getAnimations({ subtree: true }).length), 0);
  resume('tail');
  await finished(page);
  await row.getByText('150 元', { exact: true }).waitFor();
  assert.equal(requests(), 3);
  assert.equal(actions.length, 2);
  const wire = await page.evaluate(() => window.answerWire);
  const outcomes = wire.trim().split('\n').map(JSON.parse);
  assert.ok(outcomes.every((o, i) => o.sequence === i && o.refs[0] === actions[1].id));
  assert.deepEqual(
    outcomes
      .flatMap((o) => o.data?.blocks ?? [])
      .filter((b) => b.type !== 'text')
      .map((b) => b.type),
    ['slider', 'building', 'app', 'metric']
  );
  assert.doesNotMatch(wire, /offline-only-test-value|instructions|首字符是|opening/);
  for (let i = 0; i < 150 && stats.length < 2; i++) await delay(10);
  assert.ok(stats[0].swpReadyForMs >= 0);
  assert.equal(stats[0].continuationSentMs, undefined);
  assert.ok(stats[1].contentMs < stats[1].continuationSentMs);
  assert.equal(stats[1].continuationStatus, 200);
  assert.doesNotMatch(JSON.stringify(stats), /横坐标|offline-only-test-value|请画/);
});

test('a one-line result streams immediately without a redundant continuation', async (t) => {
  const { page, requests, plan, paused, resume, actions } = await textFirstHost(t);
  plan({ key: 'single', steps: ['  ', '4', null, '2', '\r', '\n', ' '] });
  await ask(page, '只给结果');
  await paused('single');
  await view(page).getByText('4', { exact: true }).waitFor();
  assert.equal(await view(page).getAttribute('data-aui-interactive'), 'streaming');
  resume('single');
  await finished(page);
  assert.equal(await view(page).locator('.text').innerText(), '42');
  assert.equal(requests(), 1);
  plan({
    key: 'lines',
    steps: ['曲线变陡。', '\n', '斜率增加。'],
    next: { key: 'detail', steps: [slider] }
  });
  await ask(page, '继续，能调吗？');
  await finished(page);
  assert.equal(requests(), 3);
  assert.deepEqual(actions[1].params.history, [{ user: '只给结果', assistant: '42' }]);
  await view(page).getByRole('slider').waitFor();
  assert.match(await view(page).innerText(), /曲线变陡。[\s\S]*斜率增加。/);
});

test('text first never executes opening directives or retries interrupted calls', async (t) => {
  const { page, requests, plan, paused, resume, actions } = await textFirstHost(t);
  plan({
    key: 'decl',
    steps: ['=', '  @', 'app 非法\n', drawing, '\n@end'],
    next: { key: 'proper', steps: ['安全正文。'] }
  });
  await ask(page, '说明图形');
  await finished(page);
  assert.equal(await view(page).locator('[data-block]').count(), 1);
  assert.equal(await view(page).locator('.text').innerText(), '安全正文。');
  assert.equal(requests(), 2);

  plan({ key: 'skip', steps: ['!'], next: { key: 'exact', steps: ['23'] } });
  await ask(page, '只给数字');
  await finished(page);
  assert.equal(await view(page).locator('.text').innerText(), '23');
  assert.equal(requests(), 4);

  plan({
    key: 'partial',
    steps: ['+首行。\n', '后续说明。'],
    next: { key: 'broken', steps: ['补充。\n'], truncated: true }
  });
  await ask(page, '断流');
  await finished(page, 'error');
  assert.match(await view(page).innerText(), /首行。[\s\S]*后续说明。/);
  assert.equal(requests(), 6);
  plan({ key: 'denied', steps: [], denied: true });
  await button(page, '重新回复').click();
  await finished(page, 'error');
  assert.equal(requests(), 7);
  assert.equal(await view(page).locator('[data-block]').count(), 0);
  plan({
    key: 'cancelLead',
    steps: ['+先看到的说明。\n', null, '迟到文字'],
    next: { key: 'cancelNext', steps: [null, slider] }
  });
  await button(page, '重新回复').click();
  await paused('cancelLead');
  await paused('cancelNext');
  await view(page).getByText('先看到的说明。', { exact: true }).waitFor();
  await button(page, '停止回复').click();
  await finished(page, 'stopped');
  resume('cancelLead');
  resume('cancelNext');
  plan({ key: 'recover', steps: ['=恢复完成。'] });
  await button(page, '重新回复').click();
  await finished(page);
  assert.equal(requests(), 10);
  assert.equal(new Set(actions.map((a) => a.id)).size, 6);
  assert.equal(await view(page).locator('.text').innerText(), '恢复完成。');

  plan({
    key: 'plain',
    steps: ['  ', '温', null, '度影响蒸发。\n', '@', 'app 不应运行\n', drawing, '\n@end'],
    next: { key: 'continued', steps: ['风也有影响。'] }
  });
  await ask(page, '举个例子');
  await paused('plain');
  await view(page).getByText('温', { exact: true }).waitFor();
  assert.equal(requests(), 11);
  resume('plain');
  await finished(page);
  assert.equal(requests(), 12);
  assert.equal(await view(page).locator('[data-block]').count(), 1);
  assert.match(await view(page).locator('.text').innerText(), /^温度影响蒸发。\s*风也有影响。$/);
  assert.doesNotMatch(
    await page.locator('main').innerText(),
    /迟到文字|PRIVATE|offline-only-test-value/
  );
});

const firstLayer = [
  's.x ??= 100;',
  "if (button('move','右移')) s.x+=10;",
  "circle(s.x,150,9,'blue');",
  '@show 移动蓝点',
  ''
].join('\n');
const nextLayer = [
  "line(0,150,s.x,150,'accent');",
  "if(button('back','左移')) s.x-=10;",
  "flow(['起点','终点'],70);",
  "meter('横向进度',s.x/480,'blue');",
  "metric('横坐标',s.x);",
  '@show 读出当前位置',
  ''
].join('\n');

test('scene stages are bounded append-only deltas across arbitrary splits', async () => {
  const id = 'staged';
  const version = sdk.sceneVersion;
  assert.equal(version, 'aui/4');
  assert.equal(sdk.createChatTool(() => [], undefined, version).spec.revision, '4');
  assert.match(sdk.createChatInstructions({}, version), /@show /);
  assert.doesNotMatch(sdk.createChatInstructions({}, sdk.programVersion), /@show /);
  const raw = '试一下。\n@app 蓝点\n' + firstLayer + nextLayer + '@end\n结束。';
  function compile(parts) {
    const local = sdk.createInteractiveStream(id, {}, version);
    for (const p of parts) local.push(p);
    assert.ok(local.finish());
    return local.runtime.snapshot;
  }
  const snapshot = compile([raw]);
  assert.deepEqual(
    snapshot.items.map((b) => b.type),
    ['text', 'app', 'text']
  );
  const app = snapshot.items[1];
  assert.ok(!app.pending);
  assert.deepEqual(
    app.steps.map((s) => s.caption),
    ['移动蓝点', '读出当前位置']
  );
  assert.equal(app.steps[1].end, app.source.length);
  assert.equal(app.source.slice(0, app.steps[0].end), firstLayer.split('@show')[0]);
  assert.doesNotMatch(snapshot.text, /s\.x|circle|@show|@end/);
  for (let i = 0; i <= raw.length; i++)
    assert.deepEqual(compile([raw.slice(0, i), raw.slice(i)]).items, snapshot.items);
  assert.deepEqual(compile(raw.split('')).items, snapshot.items);
  // Preserve original prose newlines, normalize CRLF in scene source only.
  const crlf = compile([raw.replaceAll('\n', '\r\n')]);
  assert.deepEqual(crlf.items, [{ type: 'text', text: '试一下。\r\n' }, app, snapshot.items.at(-1)]);
  const partial = compile(['@app 蓝点\n' + firstLayer + 'private();\n@sho']);
  assert.deepEqual(
    partial.items.map((b) => b.type),
    ['app', 'notice']
  );
  assert.equal(partial.items[0].pending, false);
  assert.equal(partial.items[0].incomplete, true);
  const interrupted = compile(['@app 蓝点\n' + firstLayer + '@say 稍后补充读数。\n']);
  assert.deepEqual(
    interrupted.items.map((b) => b.type),
    ['app', 'text', 'notice']
  );
  assert.equal(interrupted.items[0].incomplete, true);
  assert.equal(partial.items[0].source, firstLayer.split('@show')[0]);
  for (const tail of ['@show 空段\n', 'x'.repeat(16384) + '\n@show 过长\n', 'x();\n@show\n'.repeat(7)]) {
    const result = compile(['@app 蓝点\n' + firstLayer + tail + '@end\n后文']);
    assert.deepEqual(
      result.items.map((b) => b.type),
      ['app', 'notice', 'text']
    );
    assert.doesNotMatch(result.text, /x\(\)|@show/);
  }
  const header = { type: 'building', label: '图' };
  const step = { type: 'stage', index: 1, label: '图', source: 'circle(10,10,5);\n', caption: '图形' };
  const end = { type: 'app', label: '图', source: '' };
  const frame = { version, answerId: id, revision: 1, status: 'streaming', blocks: [header] };
  const rt = new sdk.InteractiveRuntime(id, {}, version);
  assert.ok(rt.receive(frame));
  for (const patch of [
    { index: 0 },
    { index: 2 },
    { label: '别的图' },
    { caption: '' },
    { source: 'not-closed' },
    { unknown: true }
  ]) {
    const before = rt.snapshot;
    assert.equal(rt.receive({ ...frame, revision: 2, blocks: [{ ...step, ...patch }] }), false);
    assert.equal(rt.snapshot, before);
  }
  assert.equal(rt.receive({ ...frame, revision: 2, blocks: [end] }), false);
  const note = { type: 'text', text: '说明' };
  assert.equal(rt.receive({ ...frame, revision: 2, blocks: [note] }), false);
  assert.ok(rt.receive({ ...frame, revision: 2, blocks: [step, note] }));
  const before = rt.snapshot;
  for (const blocks of [
    [step],
    [{ type: 'metric', label: '值', value: 3 }],
    [
      { ...step, index: 2 },
      { ...end, source: 'x'.repeat(16380) }
    ]
  ]) {
    assert.equal(rt.receive({ ...frame, revision: 3, blocks }), false);
    assert.equal(rt.snapshot, before);
  }
  assert.ok(
    rt.receive({ ...frame, revision: 3, status: 'complete', blocks: [{ ...step, index: 2 }, end] })
  );
  assert.equal(rt.snapshot.items[0].steps.length, 2);
  assert.deepEqual(rt.snapshot.items[1], note);
  const narrated = raw.replace('移动蓝点\n', '移动蓝点\n@say 解释\n@say @app 字面量\n');
  assert.deepEqual(compile(narrated.split('')).items, [
    snapshot.items[0],
    app,
    { type: 'text', text: '解释@app 字面量结束。' }
  ]);
  for (const old of [sdk.baseVersion, sdk.chatVersion, sdk.programVersion]) {
    const other = new sdk.InteractiveRuntime(id, {}, old);
    assert.equal(other.receive({ ...frame, version: old, blocks: [header, step] }), false);
  }
  const frames = [];
  const terminal = await sdk.streamFrames(
    { id, signal: new AbortController().signal, running: (f) => frames.push(f) },
    ('字。\n'.repeat(80) + '@app 图\n' + 'line(0,0,10,10);\n@show 层\n'.repeat(7) + '@end\n').split(''),
    version
  );
  assert.ok(frames.length <= 30);
  assert.equal(frames.flatMap((f) => f.blocks).filter((b) => b.type === 'stage').length, 7);
  const replay = new sdk.InteractiveRuntime(id, {}, version);
  for (const f of [...frames, terminal]) assert.ok(replay.receive(f));
  assert.equal(replay.snapshot.items.at(-1).steps.length, 7);
});

test('live scene upgrades preserve manual input, motion and the last good frame', async (t) => {
  const page = await openChat(t, { motion: true, width: 390 });
  await page.evaluate(() => {
    window.reveals = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      if (this.closest('[data-program]')) window.reveals.push(this.tagName.toLowerCase());
      return animate.call(this, frames, options);
    };
  });
  plan('layers', [
    '先移动点。\n@app 蓝点\n',
    "if(button('invalid','无效操作')){s.x=999; throw Error('DO_NOT_SHOW')}\n",
    firstLayer,
    { wait: 'first' },
    nextLayer,
    { wait: 'next' },
    "s.x=999;throw Error('DO_NOT_SHOW');\n@show 故障段\n",
    "metric('私人值',s.x);\n@end\n后文。"
  ]);
  await ask(page, '用一个可以移动的点说明坐标。');
  await until('layers.waiting-first');
  const row = view(page);
  const ready = row.locator('[data-program="ready"]');
  await ready.locator('ellipse[cx="100"]').waitFor();
  assert.equal(await row.getAttribute('data-aui-interactive'), 'streaming');
  assert.equal(await ready.getAttribute('data-scene-pending'), 'true');
  await button(ready, '无效操作').click();
  await ready.getByText(/保留上一次/).waitFor();
  assert.equal(await ready.locator('ellipse').getAttribute('cx'), '100');
  assert.equal(await ready.getAttribute('data-scene-pending'), 'true');
  await button(ready, '右移').click();
  await ready.locator('ellipse[cx="110"]').waitFor();
  assert.equal(await ready.getByText(/保留上一次/).count(), 0);
  await button(ready, '右移').evaluate((el) => {
    window.retained = el;
    window.reveals = [];
  });
  release('layers', 'first');
  await until('layers.waiting-next');
  await ready.locator('dd').getByText('110', { exact: true }).waitFor();
  await ready.locator('dd').getByText('22.9%', { exact: true }).waitFor();
  assert.equal(await ready.locator('svg rect').count(), 2);
  assert.ok(
    await button(ready, '右移').evaluate((el) => window.retained === el && el === document.activeElement)
  );
  const reveals = await page.evaluate(() => window.reveals);
  assert.ok(reveals.includes('path') && reveals.includes('button') && reveals.includes('p'));
  assert.ok(!reveals.includes('svg') && !reveals.includes('ellipse'));
  await button(ready, '左移').click();
  await ready.locator('ellipse[cx="100"]').waitFor();
  assert.deepEqual(await page.evaluate(() => window.reveals), reveals);
  await button(page, '暂停动效').click();
  assert.equal(await ready.evaluate((el) => el.getAnimations({ subtree: true }).length), 0);
  await button(ready, '放大交互图').click();
  const dialog = ready.getByRole('dialog');
  await button(dialog, '右移').click();
  await dialog.getByText('110', { exact: true }).waitFor();
  release('layers', 'next');
  await finished(page);
  await dialog.getByText(/保留上一次/).waitFor();
  assert.equal(await ready.getAttribute('data-scene-step'), '2');
  assert.equal(await ready.getAttribute('data-scene-fault'), 'true');
  assert.equal(await dialog.locator('[data-interactive-region=error]').count(), 1);
  assert.equal(await ready.locator('[data-interactive-loading], [data-interactive-ripple]').count(), 0);
  await button(dialog, '右移').click();
  await dialog.getByText('120', { exact: true }).waitFor();
  await button(dialog, '退出放大').click();
  await ready.locator('dialog .stage').waitFor({ state: 'detached' });
  await ready.locator('ellipse[cx="120"]').waitFor();
  assert.doesNotMatch(await row.innerText(), /DO_NOT_SHOW|故障段|私人值|999/);
  assert.match(await row.innerText(), /后文/);

  plan('freeze', ['再移动一次。\n@app 蓝点\n', firstLayer, { wait: 'stop' }, nextLayer, '@end\n']);
  await ask(page, '再画一次。');
  await until('freeze.waiting-stop');
  await ready.locator('ellipse[cx="100"]').waitFor();
  const bounds = await ready.locator('button.stage').boundingBox();
  const log = await page.getByRole('log').boundingBox();
  assert.ok(
    bounds.y >= log.y && bounds.y + bounds.height <= log.y + log.height,
    'A follow-up scene must be visible'
  );
  assert.equal(await ready.evaluate((el) => el.getAnimations({ subtree: true }).length), 0);
  await button(ready, '右移').click();
  await ready.locator('ellipse[cx="110"]').waitFor();
  await button(page, '停止回复').click();
  release('freeze', 'stop');
  await finished(page, 'stopped');
  assert.ok(await button(ready, '右移').isDisabled());
  assert.equal(await ready.getAttribute('data-scene-pending'), 'false');
  assert.equal(await ready.getAttribute('data-scene-step'), '1');
  assert.equal(await ready.locator('ellipse').getAttribute('cx'), '110');

  plan('operations', [
    "@app 运算顺序\nconst {steps,value}=sequence('editor',5,{'翻倍':n=>2*n,'减三':n=>n-3});\nflow(['始',...steps,'终']);\n@show 先组合操作\n",
    { wait: 'operations' },
    "metric('结果',value);\n@end\n"
  ]);
  await ask(page, '让数字依次经过几种变换。');
  await until('operations.waiting-operations');
  await button(ready, '添加 翻倍').click();
  await button(ready, '添加 减三').click();
  await ready.locator('svg text').getByText('减三', { exact: true }).waitFor();
  release('operations', 'operations');
  await finished(page);
  const outcome = async (n) => ready.locator('dd').getByText(String(n), { exact: true }).waitFor();
  await outcome(7);
  await button(ready, '删除末项').click();
  await outcome(10);
  await button(ready, '清空').click();
  await outcome(5);
  await button(ready, '添加 减三').click();
  await button(ready, '添加 翻倍').click();
  await outcome(4);

  // Run the SDK's actual authoring example. A second declaration after
  // @show breaks the cumulative program even when each part works alone.
  const prompt = sdk.createInteractivePrompt({}, sdk.sceneVersion);
  const editor = prompt.match(/^@app .+\n[\s\S]*?^@end$/gm)?.find((app) => app.includes('sequence('));
  assert.ok(editor);
  const tail = editor.lastIndexOf('@show');
  const cut = editor.indexOf('\n', tail) + 1;
  assert.ok(tail > editor.indexOf('@show') && cut > tail);
  plan('allocation', [editor.slice(0, cut), { wait: 'edit' }, editor.slice(cut) + '\n']);
  await ask(page, '试试分配和交换的顺序。');
  await until('allocation.waiting-edit');
  await button(ready, '添加 甲减半').click();
  await outcome('30.0%');
  await outcome('70.0%');
  release('allocation', 'edit');
  await finished(page);
  await ready.locator('ellipse[cx="160"]').waitFor();
  assert.equal(await ready.getAttribute('data-scene-fault'), null);
  await button(ready, '添加 交换').click();
  await ready.locator('ellipse[cx="320"]').waitFor();
  await button(ready, '删除末项').click();
  await ready.locator('ellipse[cx="160"]').waitFor();
  await button(ready, '清空').click();
  await ready.locator('ellipse[cx="280"]').waitFor();
});

test('Luna can select a progressive scene and explain it within one SWP answer', async (t) => {
  const { page, requests, actions, plan, paused, resume, body, stats } = await textFirstHost(t);
  await watchAnswerWire(page);
  plan({
    key: 'scene',
    steps: [
      '  >',
      '空',
      '间图可以拖动。',
      '\r\n@a',
      'pp 坐标架\n',
      'const P=orbit(); P.axes();\n@sh',
      'ow 拖动旋转坐标架\n',
      null,
      'P.ring([0,1,0]); P.vector([.6,.5,.8]);\n@show 看位置变化\n',
      "metric('视角',s._view.yaw.toFixed(2));\n@end\n@app 额外程序\n",
      drawing,
      '\n@end\n'
    ],
    next: {
      key: 'explain',
      steps: ['转动后，视角改变。', { barrier: 'finish-explanation' }, '\n@app 不能执行\n']
    }
  });
  await ask(page, '画出可以旋转的坐标架。');
  await paused('scene');
  await paused('finish-explanation');
  const row = view(page);
  await row.getByText('转动后，视角改变。', { exact: true }).waitFor();
  const graph = row.locator('[data-program=ready]');
  const stage = graph.locator('button.stage');
  await stage.waitFor();
  assert.equal(await row.getAttribute('data-aui-interactive'), 'streaming');
  assert.equal(await graph.getAttribute('data-scene-step'), '1');
  assert.equal(actions.length, 1);
  assert.equal(requests(), 2);
  assert.equal(body('scene').reasoning.effort, 'none');
  assert.deepEqual(JSON.parse(body('scene').input.at(-1).content), {
    question: '画出可以旋转的坐标架。'
  });
  assert.match(body('scene').input[0].content, /@show /);
  assert.equal(body('explain').reasoning.effort, 'medium');
  assert.doesNotMatch(body('explain').input[0].content, /空间图可以拖动/);
  const start = await stage.locator('path').first().getAttribute('d');
  await stage.press('ArrowRight');
  await page.waitForFunction(
    (start) => document.querySelector('button.stage path').getAttribute('d') !== start,
    start
  );
  resume('scene');
  await graph.locator('dd').getByText('-0.43', { exact: true }).waitFor();
  assert.equal(await graph.getAttribute('data-scene-step'), '3');
  assert.equal(await graph.getAttribute('data-scene-pending'), 'false');
  await row.getByText('转动后，视角改变。', { exact: true }).waitFor();
  resume('finish-explanation');
  await finished(page);
  assert.equal(await row.locator('[data-program]').count(), 1);
  assert.doesNotMatch(await row.innerText(), /额外程序|不能执行|@show|const P|^>/);
  assert.equal(requests(), 2);
  const wire = await page.evaluate(() => window.answerWire);
  const blocks = wire
    .trim()
    .split('\n')
    .slice(1)
    .flatMap((s) => JSON.parse(s).data.blocks);
  assert.deepEqual(
    blocks.filter((b) => b.type === 'stage').map((b) => b.index),
    [1, 2]
  );
  assert.equal(blocks.filter((b) => b.type === 'app').length, 1);
  for (let i = 0; i < 100 && !stats.length; i++) await delay(10);
  assert.equal(stats.length, 1);
  assert.ok(stats[0].sceneSelectedMs <= stats[0].contentMs);
  assert.equal(stats[0].sceneStagesMs.length, 2);
  assert.ok(stats[0].sceneStagesMs[1] <= stats[0].sceneClosedMs);
  assert.doesNotMatch(JSON.stringify(stats), /旋转|offline-only|P\.ring/);
});

test('local Chat prewarms Star Model once without a speculative answer', async (t) => {
  assert.throws(() => chatSettings({ provider: 'codex' }), /Star Model/);
  const dir = mkdtempSync(file('prewarm-'));
  const child = launch(dir, undefined, false, 'tests/local.mjs');
  t.after(async () => {
    if (!child.connected) return;
    const closed = once(child, 'exit');
    child.disconnect();
    await closed;
  });
  const { dev, preview } = await address(child);
  const stats = [];
  child.on('message', (value) => stats.push(value));
  const page = await openChat(t, { url: dev, debug: false, model: 'gpt-6-luna' });
  const live = page.locator('[data-live]');
  assert.equal(await live.getAttribute('data-live-provider'), 'Responses');
  assert.equal(await live.getAttribute('data-text-first'), 'true');
  await until('warm', dir);
  const prepared = () =>
    readFileSync(join(dir, 'phases'), 'utf8')
      .split('\n')
      .filter((s) => s.endsWith(' prepared'));
  const [spare] = prepared();
  await page.goto(preview + '/chat?demo=local');
  await page.locator('[data-mode=demo]').waitFor();
  await page.goto(dev + '/chat?mode=debug');
  await page.locator('[data-composer] textarea:not([inert] *)').waitFor();
  assert.deepEqual(prepared(), [spare]);
  assert.equal(existsSync(join(dir, 'requests')), false);
  writeFileSync(
    join(dir, 'plan.json'),
    JSON.stringify({ key: 'live', steps: [' ', '=', '真', null, '实增量。'] })
  );
  await ask(page, '说一句话');
  await until('live.paused', dir);
  await view(page).getByText('真', { exact: true }).waitFor();
  assert.equal(await view(page).getAttribute('data-aui-interactive'), 'streaming');
  assert.equal(readFileSync(join(dir, 'live.pid'), 'utf8') + ' prepared', spare);
  writeFileSync(join(dir, 'live.resume'), '');
  await finished(page);
  assert.equal(await view(page).locator('.text').innerText(), '真实增量。');
  assert.equal(readFileSync(join(dir, 'requests'), 'utf8'), 'POST\n');
  for (let i = 0; i < 100 && !stats.length; i++) await delay(10);
  assert.equal(stats.length, 1);
  assert.equal(stats[0].standbyHit, true);
  assert.equal(stats[0].connectionReused, true);
  assert.ok(stats[0].swpReadyForMs >= 0);
  assert.ok(stats[0].backendMs <= stats[0].agentMs && stats[0].agentMs <= stats[0].sentMs);
  assert.ok(stats[0].sentMs <= stats[0].deltaMs && stats[0].deltaMs <= stats[0].contentMs);
  assert.doesNotMatch(JSON.stringify(stats), /增量|说一句话|offline-only-test-value/);
});

test('development chat streams via the local model bridge and isolates demos', async (t) => {
  const dir = mkdtempSync(file('dev-'));
  const child = launch(dir, false, false, 'tests/local.mjs');
  t.after(async () => {
    if (!child.connected) return;
    const closed = once(child, 'exit');
    child.disconnect();
    await closed;
  });
  const { dev: url, preview } = await address(child);
  const page = await openChat(t, { url, debug: false, width: 480 });
  const submitted = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/__aui/interactive')) submitted.push(r.postDataJSON());
  });
  const endpoint = url + '/__aui/interactive';
  const post = (origin) =>
    fetch(endpoint, {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json', 'x-aui-chat': '4' },
      body: '{}'
    });
  assert.equal((await post('https://example.invalid')).status, 403);
  assert.equal((await post(url)).status, 400);
  await page.evaluate(() => {
    window.resizeWarnings = [];
    window.addEventListener('error', (e) => {
      if (e.message.includes('ResizeObserver')) window.resizeWarnings.push(e.message);
    });
  });
  await button(page, '换一组').click();
  await button(page, '比较小店三天的客流').click();
  assert.match(await composer(page).inputValue(), /周六/);
  await page.locator('[data-composer][data-expanded="true"]').waitFor();
  assert.equal(existsSync(join(dir, 'phases')), false);
  assert.equal(submitted.length, 0);

  const script = (key, steps) => writeFileSync(join(dir, 'plan.json'), JSON.stringify({ key, steps }));
  script('part', ['第一段。', { wait: 'end' }, '第二段。']);
  await ask(page, '说两句');
  await until('part.waiting-end', dir);
  await view(page).getByText('第一段。').waitFor();
  assert.equal(await view(page).getAttribute('data-aui-interactive'), 'streaming');
  writeFileSync(join(dir, 'part.release-end'), '');
  await finished(page);
  assert.match(await view(page).innerText(), /第二段/);
  script('follow', ['有两句。']);
  await ask(page, '有几句？');
  await finished(page);
  assert.deepEqual(submitted[1].params.history, [{ user: '说两句', assistant: '第一段。第二段。' }]);
  assert.deepEqual(await page.evaluate(() => window.resizeWarnings), []);
  await page.goto('/chat?demo=visual&mode=debug');
  await page.getByRole('slider').waitFor();
  assert.equal(await page.locator('[data-live]').count(), 0);
  assert.equal(submitted.length, 2);
  assert.equal(readFileSync(join(dir, 'phases'), 'utf8').match(/ turn\n/g).length, 2);

  const built = await openChat(t, { url: preview, debug: false });
  await built.route('**/__aui/interactive', (route) => route.fulfill({ status: 503 }), { times: 1 });
  await ask(built, '确认构建预览');
  await finished(built, 'error');
  assert.match(await view(built).innerText(), /暂时无法连接模型/);
  assert.equal(readFileSync(join(dir, 'phases'), 'utf8').match(/ turn\n/g).length, 2);
  script('built', ['构建预览已连接。']);
  await button(built, '重新回复').click();
  await finished(built);
  // A completed stream keeps a separate screen-reader announcement.
  assert.equal(await view(built).locator('.text').innerText(), '构建预览已连接。');
  assert.equal(await view(built).getByRole('status').innerText(), '回复完成');
  assert.doesNotMatch(await view(built).innerText(), /暂时无法连接模型/);
  assert.equal(readFileSync(join(dir, 'phases'), 'utf8').match(/ turn\n/g).length, 3);
});

test('release and debug share the current draft and streaming answer', async (t) => {
  const page = await openChat(t, { debug: false, width: 360 });
  const sent = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/__aui/interactive')) sent.push(r.postDataJSON());
  });
  const checkRelease = async () => {
    await page.locator('[data-mode=release]').waitFor();
    assert.equal(
      await page
        .locator('a[href="/docs"],[data-first-content],[data-answer] details,footer select,[data-demo]')
        .count(),
      0
    );
    assert.doesNotMatch(
      await page.locator('body').innerText(),
      /模型配置|Star Model|Responses|Codex|SWP|aui-offline-test|模拟|回执|Debug|Release/
    );
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  };
  const mode = async (name) => {
    await button(page, '对话设置').click();
    await button(page, name).click();
    await page.locator('[data-mode=' + name.toLowerCase() + ']').waitFor();
  };
  await checkRelease();
  await page.locator('.privacy button').click();
  await page.getByText(/模型会收到你的问题/).waitFor();
  await page.keyboard.press('Escape');
  await button(page, '傍晚的云为什么会变红？').click();
  const draft = await composer(page).inputValue();
  await composer(page).evaluate((field) => {
    window.draftField = field;
  });
  await button(page, '思考程度，标准').click();
  await page.getByRole('menuitemradio', { name: '快速' }).click();
  await mode('Debug');
  await page.getByText('Star Model · aui-offline-test · Responses · SWP', { exact: true }).waitFor();
  await page.getByRole('combobox', { name: '文字动效' }).selectOption('rise');
  await page.getByRole('combobox', { name: '文字速度' }).selectOption('2');
  await mode('Release');
  await checkRelease();
  assert.equal(await composer(page).inputValue(), draft);
  assert.ok(await composer(page).evaluate((field) => window.draftField === field));
  await button(page, '思考程度，快速').waitFor();
  assert.equal(sent.length, 0);

  plan('display', ['一共 600 元。\n', slider, { wait: 'control' }, metric]);
  await ask(page, '分摊费用');
  await until('display.waiting-control');
  const control = view(page).getByRole('slider');
  await control.press('ArrowRight');
  await composer(page).fill('还有个问题');
  await control.evaluate((node) => {
    window.control = node;
  });
  await mode('Debug');
  await page.locator('footer .trace').filter({ hasText: /首段/ }).waitFor();
  assert.equal(await page.getByRole('combobox', { name: '文字速度' }).inputValue(), '2');
  await button(page, '返回 Release').click();
  await checkRelease();
  assert.ok(await control.evaluate((node) => node === window.control));
  assert.equal(await control.inputValue(), '4');
  await button(page, '停止回复').waitFor();
  release('display', 'control');
  await finished(page);
  assert.equal(await view(page).locator('output').innerText(), '150 元');
  await mode('Debug');
  await page.getByText('回答结构', { exact: true }).click();
  await page.locator('[data-first-content]').waitFor();
  await mode('Release');
  await checkRelease();
  assert.equal(await composer(page).inputValue(), '还有个问题');
  await button(page, '新对话').click();
  await button(page, '历史对话').click();
  await page.getByRole('searchbox').fill('不会命中');
  await page.getByText('没有找到对话').waitFor();
  await page.getByRole('searchbox').fill('费用');
  await button(page, '分摊费用').click();
  assert.equal(await control.inputValue(), '4');
  assert.equal(await composer(page).inputValue(), '还有个问题');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].params.assistant, 'quick');
});
