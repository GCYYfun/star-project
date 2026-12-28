import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FramePacing } from '../../apps/star-game/web/src/lib/realm/pacing.ts';

test('GPU polling never blocks or creates a backlog of obsolete frames', () => {
  const deleted = [];
  let ready = false;
  let counter = 0;
  const gate = new FramePacing({
    TIMEOUT_EXPIRED: 1,
    SYNC_GPU_COMMANDS_COMPLETE: 2,
    fenceSync: () => ++counter,
    clientWaitSync: (_, flags, wait) => {
      assert.equal(flags, 0);
      assert.equal(wait, 0);
      return ready ? 3 : 1;
    },
    deleteSync: (fence) => deleted.push(fence)
  });
  assert.equal(gate.ready(), true);
  gate.submitted();
  for (let i = 0; i < 10; i++) assert.equal(gate.ready(), false);
  assert.deepEqual(deleted, []);
  ready = true;
  assert.equal(gate.ready(), true);
  gate.submitted();
  gate.release();
  gate.release();
  assert.deepEqual(deleted, [1, 2]);
});
