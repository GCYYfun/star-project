// Explicitly opt in. This samples real model choices, separate from offline CI.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { watchAnswerWire } from './aui-live-wire.mjs';

const { chromium } = createRequire(resolve('package.json'))('playwright');
const origin = process.argv[2] ?? 'http://127.0.0.1:5198';
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
const out = resolve(process.argv[3] ?? 'test-results/aui-live');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const errors = [];
try {
  const page = await browser.newPage({ baseURL: origin, viewport: { width: 1100, height: 900 } });
  page.on('pageerror', (err) => errors.push(err.message));
  page.setDefaultTimeout(115000);
  await page.goto('/chat');
  await watchAnswerWire(page);
  await page.locator('[data-live]').waitFor({ timeout: 10000 });
  const model = await page.locator('[data-live]').getAttribute('data-live');
  console.log('AUI Chat', model);
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const shot = async (name) => {
    await page.screenshot({ path: out + '/' + name + '.png', animations: 'disabled' });
  };
  await shot('start');
  const input = page.getByRole('textbox', { name: '消息' });
  let count = 0;
  async function ask(name, text, follow = false) {
    if (count && !follow) {
      await page.getByRole('button', { name: '新对话' }).click();
      count = 0;
    }
    const next = page.waitForResponse((res) => res.url() === origin + '/__aui/interactive');
    const start = Date.now();
    await input.fill(text);
    await input.press('Enter');
    const response = await next;
    assert.equal(response.status(), 200);
    const view = page.locator('[data-aui-interactive]').nth(count++);
    await view.locator('xpath=self::*[@data-aui-interactive!="streaming"]').waitFor();
    const state = await view.getAttribute('data-aui-interactive');
    const frames = (await page.evaluate(() => window.answerWire))
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line));
    const blocks = await view
      .locator('[data-block]')
      .evaluateAll((nodes) => nodes.map((n) => n.dataset.block));
    const first = frames[0];
    const elapsed = Date.now() - start;
    await shot(name);
    console.log(
      JSON.stringify({
        name,
        elapsed,
        state,
        blocks,
        receipts: frames.length,
        answer: (await view.innerText()).slice(0, 450)
      })
    );
    assert.equal(state, 'complete');
    assert.equal(first.status, 'accepted');
    assert.equal(frames.at(-1).status, 'completed');
    assert.ok(frames.length >= 3);
    for (const [index, receipt] of frames.entries()) {
      assert.equal(receipt.sequence, index);
      assert.deepEqual(receipt.refs, first.refs);
      if (index) {
        assert.equal(receipt.data.version, 'aui/4');
        assert.equal(receipt.data.revision, index);
      }
    }
    assert.ok(!blocks.includes('notice'));
    assert.ok(!(await view.innerText()).includes('@ui '));
    return view;
  }
  await ask('brief', '请用一句话解释，为什么会有回声？');
  const wave = await ask('wave', '正弦波的频率和振幅有什么区别？我想自己试几组数，观察一秒内的变化。');
  const slider = wave.getByRole('slider').first();
  if (await slider.count()) {
    const before = await slider.inputValue();
    const plot = wave.locator('.curve').first();
    const curve = (await plot.count()) && (await plot.getAttribute('d'));
    await slider.press(before === (await slider.getAttribute('max')) ? 'ArrowLeft' : 'ArrowRight');
    assert.notEqual(before, await slider.inputValue());
    if (curve) assert.notEqual(await plot.getAttribute('d'), curve);
    await shot('adjusted');
    console.log('changed', await slider.getAttribute('aria-label'), before, await slider.inputValue());
    await ask('followup', '按我刚才调整后的数值，告诉我现在的频率和振幅。只写一句话。', true);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await ask(
    'comparison',
    '上周书店周三卖出 17 本、周四 43 本、周五 35 本、周六 58 本。比较这几天的销量，最高比最低多多少？'
  );
  await page.setViewportSize({ width: 1100, height: 1000 });
  await ask(
    'images',
    '我在写一篇沙漠日落的游记。现有的两张风景插画里哪张更合适？让我看看你选的那张，讲讲构图。'
  );
  const choices = await ask(
    'preview',
    '下周和 Alex 评审设计稿，用示例空档。我想从中选一个，再看对应的邀请草稿。'
  );
  if (await choices.getByRole('radio').count()) {
    await choices.getByRole('radio').first().press('ArrowDown');
    await shot('selected');
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
