import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alternative, secondsUntilReady } from '../../apps/star-game/web/src/lib/resources.ts';

const place = (id, x, material = 'wood', north = false) => ({
  id,
  point: { x, z: 0 },
  material,
  north
});

test('the World clock controls shared availability and a depleted site suggests a reachable source', () => {
  const current = place('cedar', 1);
  const nearest = place('pine', 3);
  const scene = {
    now: 12000,
    ready: { cedar: 28000, pine: 17000 },
    sites: [
      current,
      place('quarry', 1, 'stone'),
      place('north', 1.2, 'wood', true),
      place('distant', 20),
      nearest
    ]
  };
  // The scene event may arrive before the next rendered frame.
  assert.equal(secondsUntilReady(scene, current.id, 9000), 16);
  assert.equal(secondsUntilReady(scene, current.id, 27999), 1);
  assert.equal(alternative(scene, current, 16999).id, 'distant');
  assert.equal(alternative(scene, current, 17000), nearest);
  assert.equal(secondsUntilReady(scene, current.id, 28000), 0);
  assert.equal(alternative(scene, current, 28000), undefined);
  scene.ready.distant = 23000;
  assert.equal(alternative(scene, current, 16000), undefined);
});
