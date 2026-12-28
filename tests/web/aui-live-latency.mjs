// Explicit online benchmark. By default one real "你好" per origin per round. No transcript logging.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const chat = process.argv[2] === '--conversation';
const origins = process.argv.slice(chat ? 3 : 2);
const questions = chat ? JSON.parse(readFileSync(0, 'utf8')) : ['你好'];
assert.ok(
  Array.isArray(questions) &&
    questions.length &&
    questions.every((q) => typeof q === 'string' && q.trim() && q.length <= 8192)
);
const rounds = Number(process.env.AUI_CHAT_ROUNDS ?? 1);
const settleMs = Number(process.env.AUI_CHAT_SETTLE_MS ?? 0);
const mode = process.env.AUI_CHAT_MODE ?? 'release';
assert.ok(['release', 'debug'].includes(mode));
const effort = process.env.AUI_CHAT_EFFORT ?? 'standard';
const levels = { quick: '快速', standard: '标准', deep: '深入' };
assert.ok(origins.length, 'Pass at least one live Chat loopback origin');
assert.ok(Number.isSafeInteger(rounds) && rounds > 0);
assert.ok(Number.isSafeInteger(settleMs) && settleMs >= 0 && settleMs <= 60000);
assert.ok(Object.hasOwn(levels, effort));
for (const origin of origins) assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);

const { chromium } = createRequire(resolve('package.json'))('playwright');
const browser = await chromium.launch();
let model;
try {
  for (let i = 0; i < rounds; i++) {
    for (const origin of i % 2 ? [...origins].reverse() : origins) {
      const page = await browser.newPage({ viewport: { width: 1024, height: 900 } });
      page.setDefaultTimeout(110000);
      await page.goto(origin + (mode === 'release' ? '/chat' : '/chat?mode=debug'));
      await page.locator('[data-composer] textarea:not([inert] *)').waitFor({ timeout: 15000 });
      if (settleMs) await delay(settleMs);
      assert.equal(await page.locator('[data-live]').getAttribute('data-mode'), mode);
      await page.getByRole('button', { name: '思考程度，标准' }).waitFor({ timeout: 10000 });
      const current = await page.locator('[data-live]').getAttribute('data-live', { timeout: 10000 });
      assert.ok(current);
      model ??= current;
      assert.equal(current, model);
      const provider = await page.locator('[data-live]').getAttribute('data-live-provider');
      assert.equal(provider, 'Responses');
      const trial = { round: i + 1, origin, mode, model, provider, effort, settleMs };
      if (effort !== 'standard') {
        await page.getByRole('button', { name: '思考程度，标准' }).click();
        await page.getByRole('menuitemradio', { name: levels[effort] }).click();
      }
      const input = page.getByRole('textbox', { name: '消息' });
      const textFirst = (await page.locator('[data-live]').getAttribute('data-text-first')) === 'true';
      await page.evaluate(async () => {
        await document.fonts.ready;
        const send = window.fetch;
        window.fetch = async function (...args) {
          if (args[0] === '/__aui/interactive')
            window.sample.requestMs = Math.round(performance.now() - window.startTime);
          const response = await send.apply(this, args);
          if (response.url.endsWith('/__aui/interactive'))
            window.sample.headersMs = Math.round(performance.now() - window.startTime);
          return response;
        };
      });
      for (const [index, question] of questions.entries()) {
        await input.fill(question);
        await page.evaluate((index) => {
          const sample = (window.sample = {});
          function firstGlyphVisible(el) {
            if (!el || !el.checkVisibility({ opacityProperty: true })) return false;
            const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
              const start = node.data.search(/\S/u);
              if (start < 0 || !node.parentElement.checkVisibility({ opacityProperty: true })) continue;
              const range = new Range();
              range.setStart(node, start);
              range.setEnd(node, start + (node.data.codePointAt(start) > 65535 ? 2 : 1));
              const box = range.getBoundingClientRect();
              const bounds = el.closest('[role=log]').getBoundingClientRect();
              if (
                box.width &&
                box.height &&
                box.top >= Math.max(0, bounds.top) &&
                box.bottom <= Math.min(innerHeight, bounds.bottom) &&
                box.left >= 0 &&
                box.right <= innerWidth
              )
                return true;
            }
            return false;
          }
          function visibleDrawing(program) {
            const bounds = program.closest('[role=log]').getBoundingClientRect();
            return Array.from(program.querySelectorAll('button.stage svg > *')).some((node) => {
              if (!node.checkVisibility({ opacityProperty: true })) return false;
              const box = node.getBoundingClientRect();
              const style = getComputedStyle(node);
              if (
                style.fill === 'none' &&
                (style.stroke === 'none' || Number.parseFloat(style.strokeWidth) === 0)
              )
                return false;
              return (
                (box.width || box.height) &&
                box.bottom >= Math.max(bounds.top, 0) &&
                box.top <= Math.min(bounds.bottom, innerHeight) &&
                box.left < innerWidth &&
                box.right > 0
              );
            });
          }
          document.addEventListener(
            'keydown',
            (event) => {
              if (event.key !== 'Enter') return;
              const start = (window.startTime = performance.now());
              function measure() {
                const answer = document.querySelectorAll('[data-aui-interactive]')[index];
                const ms = Math.round(performance.now() - start);
                if (answer) {
                  if (
                    sample.visibleMs === undefined &&
                    firstGlyphVisible(answer.querySelector('[data-block="text"] .text'))
                  )
                    sample.visibleMs = ms;
                  if (answer.querySelector('[data-block="building"]')) sample.buildingMs ??= ms;
                  const program = answer.querySelector('[data-program]');
                  const scene = program?.dataset;
                  const step = Number(scene?.sceneStep);
                  const target = Number(scene?.sceneTarget);
                  if (scene?.program === 'ready') {
                    sample.programReadyMs ??= ms;
                    if (sample.drawingMs === undefined && visibleDrawing(program)) sample.drawingMs = ms;
                    if (target > 0 && step > 0) {
                      (sample.stagesMs ??= {})[step] ??= ms;
                      if (scene.scenePending === 'false' && step === target && !scene.sceneFault)
                        sample.lastStageMs ??= sample.stagesMs[step];
                    }
                    if (
                      !sample.narrationMs &&
                      firstGlyphVisible(
                        answer.querySelector('[data-block=app] ~ [data-block=text] .text')
                      )
                    )
                      sample.narrationMs = ms;
                  }
                  if (
                    answer.querySelector(
                      '[data-block]:not([data-block="text"],[data-block="app"],[data-block="building"],[data-block="notice"])'
                    )
                  )
                    sample.componentMs ??= ms;
                  if (answer.dataset.auiInteractive !== 'streaming') {
                    sample.finishedMs ??= ms;
                    const waitingForStage =
                      answer.dataset.auiInteractive === 'complete' &&
                      scene?.program === 'ready' &&
                      !scene.sceneFault &&
                      target > step;
                    // A short answer may finish before the first visible animation frame.
                    const waitForPaint =
                      sample.visibleMs === undefined &&
                      ms - sample.finishedMs < 500 &&
                      answer.querySelector('[data-block="text"] .text')?.textContent.trim();
                    if (
                      !waitForPaint &&
                      !waitingForStage &&
                      (answer.dataset.auiInteractive !== 'complete' || scene?.program !== 'loading')
                    ) {
                      sample.programFailed = scene?.program === 'failed' || !!scene?.sceneFault;
                      sample.measured = true;
                      return;
                    }
                  }
                }
                requestAnimationFrame(measure);
              }
              requestAnimationFrame(measure);
            },
            { capture: true, once: true }
          );
        }, index);
        const row = { ...trial, textFirst, turn: index + 1 };
        await input.press('Enter');
        try {
          await page.waitForFunction(() => window.sample.measured);
        } catch {
          console.log(JSON.stringify({ ...row, failed: true, reason: 'timeout' }));
          throw new Error('No final frame before deadline');
        }
        const sample = await page.evaluate((index) => {
          const view = document.querySelectorAll('[data-aui-interactive]')[index];
          const first = view.closest('[data-answer]').querySelector('[data-first-content]')
            ?.dataset.firstContent;
          const blocks = Array.from(view.querySelectorAll('[data-block]'), (n) => n.dataset.block);
          const { measured, ...times } = window.sample;
          return {
            ...times,
            blocks,
            firstContentMs: first === undefined ? undefined : Number(first),
            failed:
              view.dataset.auiInteractive !== 'complete' ||
              times.programFailed ||
              blocks.includes('notice') ||
              (!blocks.length && times.visibleMs === undefined)
          };
        }, index);
        console.log(
          JSON.stringify({
            ...row,
            ...sample,
            underOneSecond: !sample.failed && sample.visibleMs < 1000
          })
        );
        if (sample.failed) {
          // A local program failure need not discard the remaining questions.
          // Keep this sample failed and never retry the original request.
          if (chat && sample.programFailed) process.exitCode = 1;
          else throw new Error('No complete answer. Check host stages before trying again.');
        }
      }
      await page.close();
    }
  }
} finally {
  await browser.close();
}
