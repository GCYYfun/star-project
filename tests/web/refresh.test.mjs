import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RefreshQueue } from '../../apps/star-link/typescript/src/refresh.ts';

test('a burst during a read triggers one fresh read and waits for that result', async () => {
  const first = Promise.withResolvers();
  const next = Promise.withResolvers();
  let reads = 0;
  const queue = new RefreshQueue(() => (++reads === 1 ? first.promise : next.promise));
  const old = queue.request();
  assert.equal(queue.request(), old);
  await Promise.resolve();
  assert.equal(reads, 1);
  const updates = Array.from({ length: 50 }, () => queue.request());
  assert.ok(updates.every((read) => read === updates[0] && read !== old));
  let fresh = false;
  const done = Promise.all(updates).then(() => (fresh = true));
  first.resolve();
  await old;
  assert.equal(reads, 2);
  assert.equal(fresh, false);
  next.resolve();
  await done;
  assert.equal(fresh, true);
});

test('a failed read cannot poison subsequent refreshes', async () => {
  let reads = 0;
  const queue = new RefreshQueue(async () => {
    if (++reads === 1) throw new Error('timeout');
  });
  await assert.rejects(queue.request(), /timeout/);
  await queue.request();
  assert.equal(reads, 2);
});
