// Explicit online benchmark. One real "你好" per origin per round. No transcript logging.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const origins = process.argv.slice(2);
const rounds = Number(process.env.AUI_CHAT_ROUNDS ?? 1);
assert.ok(origins.length, 'Pass at least one live Chat loopback origin');
assert.ok(Number.isSafeInteger(rounds) && rounds > 0);
for (const origin of origins) assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);

const { chromium } = createRequire(resolve('package.json'))('playwright');
const browser = await chromium.launch();
let model;
try {
  for (let i = 0; i < rounds; i++) {
    for (const origin of i % 2 ? [...origins].reverse() : origins) {
      const page = await browser.newPage({ viewport: { width: 1024, height: 900 } });
      page.setDefaultTimeout(110000);
      await page.goto(origin + '/chat');
      await page.getByRole('button', { name: '思考程度，标准' }).waitFor({ timeout: 10000 });
      const current = await page.locator('[data-live]').getAttribute('data-live', { timeout: 10000 });
      assert.ok(current);
      model ??= current;
      assert.equal(current, model);
      const input = page.getByRole('textbox', { name: '消息' });
      await input.fill('你好');
      await page.evaluate(async () => {
        await document.fonts.ready;
        const ms = () => Math.round(performance.now() - window.startTime);
        const sample = (window.sample = {});
        document.addEventListener(
          'keydown',
          (event) => {
            if (event.key !== 'Enter') return;
            window.startTime = performance.now();
            function firstText() {
              const text = document.querySelector('[data-block="text"] .text');
              if (
                text?.innerText.trim() &&
                text.checkVisibility({ opacityProperty: true }) &&
                text.getBoundingClientRect().height
              ) {
                sample.visibleMs = ms();
              } else requestAnimationFrame(firstText);
            }
            requestAnimationFrame(firstText);
          },
          { capture: true, once: true }
        );
        const send = window.fetch;
        window.fetch = async function (...args) {
          const response = await send.apply(this, args);
          if (response.url.endsWith('/__aui/answer')) sample.headersMs = ms();
          return response;
        };
      });
      await input.press('Enter');
      const done = page.locator('[data-aui-answer]:not([data-aui-answer="streaming"])');
      await done.waitFor();
      assert.equal(await done.getAttribute('data-aui-answer'), 'complete');
      await page.waitForFunction(() => window.sample.visibleMs !== undefined, null, { timeout: 3000 });
      const sample = await page.evaluate(() => ({
        ...window.sample,
        firstContentMs: document.querySelector('[data-first-content]')?.dataset.firstContent
      }));
      if (sample.firstContentMs !== undefined) sample.firstContentMs = Number(sample.firstContentMs);
      console.log(JSON.stringify({ round: i + 1, origin, model, ...sample }));
      await page.close();
    }
  }
} finally {
  await browser.close();
}
