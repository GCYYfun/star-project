import assert from 'node:assert/strict';
import { Connection } from '../../packages/star-world-protocol/typescript/dist/index.js';

let enabled = true;
const errors = [];
const station = await Connection.connect(process.argv[2], {
  identity: 'node',
  ticket: 'node',
  accepts: [],
  capabilityWatch: true,
  visible: () => enabled,
  onWatchError: (_, error) => errors.push(error),
  tools: [
    {
      spec: {
        name: 'sample.read',
        revision: '1',
        description: 'Read',
        input_schema: { type: 'object' }
      },
      handle: () => ({ text: 'ok' })
    }
  ]
});
try {
  assert.ok(station.watchEnabled);
  const done = Promise.withResolvers();
  const first = await station.watchCapabilities('py', (peer, view, delta) => {
    enabled = view.version === 2;
    assert.equal(peer, 'py');
    assert.equal(view.events.length, enabled ? 2 : 1);
    assert.equal(delta[enabled ? 'added' : 'removed'].events[0].direction, 'accepts');
    const changes = station.publishCapabilities();
    assert.equal(changes.get(peer).version, view.version);
    assert.equal(station.publishCapabilities().size, 0);
    if (enabled) done.resolve();
  });
  assert.equal(first.events.length, 2);
  console.log('ready');
  await done.promise;
  assert.equal(station.watchedCapabilities('py').version, 2);
  await station.unwatchCapabilities('py');
  assert.equal(station.watchedCapabilities('py'), undefined);
  assert.deepEqual(errors, []);
} finally {
  station.close();
}
