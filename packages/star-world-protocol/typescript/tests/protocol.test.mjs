import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decode, encode, RejectAction } from '../dist/index.js';
import { Contracts } from '../dist/contracts.js';
import { Executor } from '../dist/execution.js';

const data = {
  type: 'object',
  properties: { n: { type: 'integer' } },
  required: ['n'],
  additionalProperties: false
};
const spec = {
  name: 'read',
  revision: '1',
  description: 'Read the tides',
  input_schema: data,
  output_schema: data
};
const packet = () => ({
  sender: 'reader',
  recipient: 'station',
  id: 'envelope',
  type: 'message',
  payload: {
    type: 'action',
    content: { action_id: 'a', name: 'read', revision: '1', intent: 'measure', params: { n: 0 } }
  }
});

test('strict wire decoding rejects ambiguous messages before execution', () => {
  const p = packet();
  const wire = encode(p);
  assert.deepEqual(decode(wire), p);
  assert.throws(() => decode(wire.replace('"n":0', '"n":0,"\\u006e":1')), /duplicate_key/);
  assert.throws(() => decode(wire.replace('"n":0', '"n":9007199254740992')), /invalid_number/);
  assert.throws(() => decode(wire.replace('"n":0', '"n":"\\ud800"')), /invalid_unicode/);
  assert.throws(
    () => decode(wire.replace('"n":0', '"n":' + '['.repeat(80) + '0' + ']'.repeat(80))),
    /too_deep/
  );
  const nested = packet();
  nested.payload.content.params = { 'a"{}': 'a\\" { } :', x: { nested: [{}, '🌊'] } };
  assert.deepEqual(decode(encode(nested)), nested);
  const bad = packet();
  bad.payload.content.params.n = NaN;
  assert.throws(() => encode(bad), /invalid_number/);
  assert.throws(
    () =>
      encode({
        ...p,
        payload: {
          type: 'event',
          content: { event_id: 'a', name: 'tide', revision: '1', data: {}, refs: ['a'] }
        }
      }),
    /self_reference/
  );
});

test('pinned contracts and controlled failures', async () => {
  let count = 0;
  const catalog = new Contracts({
    identity: 'station',
    ticket: 'test',
    accepts: [],
    tools: [
      {
        spec,
        handle(action, params) {
          count++;
          if (params.n === 1) throw new RejectAction('no');
          action.accepted('measuring');
          if (params.n === 2) throw new RejectAction('late');
          if (params.n === 3) return { n: undefined };
          return params;
        }
      }
    ]
  });
  assert.throws(
    () => catalog.learn('station', [{ ...spec, description: 'changed' }]),
    /revision_conflict/
  );
  const runtime = new Executor(catalog);
  const collect = async (n, actionId) => {
    const p = packet();
    p.payload.content.params = { n };
    p.payload.content.action_id = actionId;
    const results = [];
    await runtime.run(p, (item) => results.push(item));
    return results;
  };
  const first = await collect(0, 'a');
  assert.deepEqual(await collect(0, 'a'), first);
  await assert.rejects(collect(1, 'a'), /action_conflict/);
  assert.equal(count, 1);
  assert.equal((await collect(1, 'b')).at(-1).status, 'rejected');
  assert.equal((await collect(2, 'c')).at(-1).status, 'failed');
  assert.equal((await collect(3, 'd')).at(-1).status, 'failed');
  assert.equal((await collect(null, 'e')).at(-1).status, 'rejected');
  assert.equal(count, 4);
  runtime.close();
});
