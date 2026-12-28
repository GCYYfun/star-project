import assert from 'node:assert/strict';
import { test } from 'node:test';
import { island, button } from './fixture.mjs';
import { cycle } from '../../apps/star-game/web/src/lib/realm/daylight.ts';

// Shift only the presented server timestamps in this isolated browser. No
// clock override is exposed by the game or injected into the production save.
function islandClock(cycle) {
  const start = Math.ceil(Date.now() / cycle) * cycle;
  const origin = Date.now();
  window.phase = 0.5;
  window.seenPhase = null;
  window.WebSocket = class extends WebSocket {
    set onmessage(handle) {
      super.onmessage = (event) => {
        const packet = JSON.parse(event.data);
        const data = packet.payload?.content?.data;
        if (packet.sender === 'world' && data?.now && (data.actors || data.ship)) {
          const offset = start + Math.round(window.phase * cycle) - origin;
          data.now += offset;
          if (data.nextArrival) data.nextArrival += offset;
          window.seenPhase = window.phase;
          return handle.call(this, new MessageEvent('message', { data: JSON.stringify(packet) }));
        }
        return handle.call(this, event);
      };
    }
    get onmessage() {
      return super.onmessage;
    }
  };
}

async function daylightSample(page, name) {
  const pixels = await page.screenshot({ path: `test-results/island-${name}.png` });
  return await page.evaluate(async (encoded) => {
    const frame = new Image();
    frame.src = 'data:image/png;base64,' + encoded;
    await frame.decode();
    const surface = document.createElement('canvas');
    surface.width = 48;
    surface.height = 24;
    const ctx = surface.getContext('2d');
    ctx.drawImage(frame, 0, 0, 48, 24);
    const bytes = ctx.getImageData(0, 0, 48, 24).data;
    const rgb = [0, 0, 0];
    for (let i = 0; i < bytes.length; i += 4)
      for (let j = 0; j < 3; j++) rgb[j] += bytes[i + j] / (48 * 24);
    return rgb;
  }, pixels.toString('base64'));
}

test('the island remains navigable by moonlight with reduced motion', { timeout: 100000 }, async (t) => {
  const { visit, errors } = await island(t, process.env.STAR_NIGHT_TEST_PORT ?? '38830', 3);
  const page = await visit({ viewport: { width: 1120, height: 690 }, reducedMotion: 'reduce' });
  page.on('console', (msg) => {
    if (msg.type() === 'error' && /shader|webgl/i.test(msg.text()))
      errors.push(msg.text().slice(0, 240));
  });
  await page.addInitScript(islandClock, cycle);
  await page.goto('/game/');
  await button(page, '游客进入').click();
  await page.getByRole('meter', { name: '体力' }).waitFor();
  const phase = async (progress) => {
    await page.evaluate((value) => {
      window.phase = value;
    }, progress);
    await page.waitForFunction((value) => window.seenPhase === value, progress);
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    );
  };
  await phase(0.5);
  const noon = await daylightSample(page, 'noon');
  await phase(0.78);
  const dusk = await daylightSample(page, 'sunset');
  await phase(1);
  const night = await daylightSample(page, 'moon');
  assert.deepEqual(errors, []);
  assert(noon[1] > dusk[1] && dusk[0] > night[0], JSON.stringify({ noon, dusk, night }));
  assert(night[2] > night[0] && night[1] > 35, JSON.stringify(night));
  await button(page, '全岛视角').click();
  await button(page, '返回跟随视角').waitFor();
  await daylightSample(page, 'overview');
  await button(page, '返回跟随视角').click();
  await button(page, '全岛视角').waitFor();
});

// Model slow animation frames without overriding the World clock. Sample the
// resized WebGL surface before the compositor releases its drawing buffer.
function slowFrames() {
  const request = window.requestAnimationFrame.bind(window);
  let last,
    offset = 0;
  window.requestAnimationFrame = (draw) =>
    request((time) => {
      const view = document.querySelector('main > canvas');
      const width = view?.width;
      if (view && last !== time && !window.resizeSample) {
        last = time;
        offset += 1300;
      }
      draw(time + offset);
      if (!view || window.resizeSample || view.width >= width) return;
      const sample = document.createElement('canvas');
      sample.width = 16;
      sample.height = 12;
      const ctx = sample.getContext('2d');
      ctx.drawImage(view, 0, 0, sample.width, sample.height);
      const pixels = ctx.getImageData(0, 0, sample.width, sample.height).data;
      const green = pixels.filter((_, i) => i % 4 === 1);
      window.resizeSample = { width, next: view.width, range: Math.max(...green) - Math.min(...green) };
    });
}

test('a resolution drop still presents the island in the same frame', async (t) => {
  const { visit, errors } = await island(t, process.env.STAR_NIGHT_TEST_PORT ?? '38830', 3);
  const page = await visit({ viewport: { width: 900, height: 600 } });
  await page.addInitScript(slowFrames);
  await page.goto('/game/');
  await page.waitForFunction(() => window.resizeSample);
  const result = await page.evaluate(() => window.resizeSample);
  assert.ok(result.next < result.width);
  assert.ok(result.range > 0, JSON.stringify(result));
  assert.deepEqual(errors, []);
});
