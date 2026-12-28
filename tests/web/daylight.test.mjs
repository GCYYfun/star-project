import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cycle, daylight } from '../../apps/star-game/web/src/lib/realm/daylight.ts';

test('island light follows the world clock and crosses midnight smoothly', () => {
  const noon = { sun: 1, twilight: 0, moon: 0 };
  const midnight = { sun: 0, twilight: 0, moon: 1 };
  const epoch = cycle * 2200000;
  assert.deepEqual(daylight(epoch), midnight);
  assert.deepEqual(daylight(epoch + cycle / 2), noon);
  assert.deepEqual(daylight(epoch, 0), noon, 'start screen');
  assert(daylight(epoch + cycle * 0.21).twilight > 0.95);
  let last = daylight(epoch - 1000);
  for (let t = 0; t <= cycle; t += 1000) {
    const scene = daylight(epoch + t);
    assert.deepEqual(daylight(epoch + t + cycle), scene);
    assert(Math.abs(scene.sun + scene.twilight + scene.moon - 1) < 1e-9);
    for (const [key, value] of Object.entries(scene)) {
      assert(value >= 0 && value <= 1);
      assert(Math.abs(last[key] - value) < 0.04);
    }
    last = scene;
  }
});
