import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SceneClock } from '../../apps/star-game/web/src/lib/clock.ts';

test('late topics cannot rewind a walk or add time while disconnected', () => {
  let now = 50;
  const clock = new SceneClock(() => now);
  clock.observe(10000);
  clock.connect(true);
  now += 600;
  clock.observe(10100);
  assert.equal(clock.time(), 10600);
  clock.connect(false);
  now += 30000;
  assert.equal(clock.time(), 10600);
  clock.observe(10650);
  clock.connect(true);
  now += 5;
  assert.equal(clock.time(), 10655);
  // A new movement receipt can precede the next scene event.
  clock.observe(41000);
  assert.equal(clock.time(), 41000);
});
