/** A developer project using only the installed SDK surface and Node's native WebSocket. */
import assert from 'node:assert/strict';
import { Connection } from '../../packages/star-world-protocol/typescript/dist/index.js';

const value = {
  type: 'object',
  properties: { n: { type: 'integer' } },
  required: ['n'],
  additionalProperties: false
};
const spec = {
  name: 'tide.scale',
  description: 'Apply the remote tide correction',
  revision: '1',
  input_schema: value,
  output_schema: value,
  update: { mode: 'snapshot', schema: value }
};
const contact = { name: 'tide.reading', description: 'Reading', revision: '1', schema: value };
const admission = {
  identity: 'station',
  ticket: 'station-once',
  accepts: [{ ...contact, direction: 'accepts' }],
  emits: [{ ...contact, direction: 'emits' }],
  tools: [
    {
      spec,
      async handle(action, params) {
        assert.equal(action.sender, 'observer');
        action.accepted('measuring');
        action.running(params);
        // This request arrives on the same WebSocket while the original is outstanding.
        const result = await station.call(action.sender, 'tide.offset', '1', 'measure', params);
        assert.equal(result.status, 'completed');
        await station.emitEvent(action.sender, contact.name, '1', result.data, { refs: [action.id] });
        return result.data;
      }
    }
  ]
};
const timeout = setTimeout(() => {
  process.exitCode = 1;
  station?.close();
}, 18000);
const station = await Connection.connect(process.argv[2], admission, (event) => {
  assert.equal(event.sender, 'observer');
  assert.deepEqual(event.data, { n: 11 });
  console.log('done');
  clearTimeout(timeout);
  station.close();
});
const catalog = await station.listCapabilities('observer');
assert.deepEqual(
  catalog.tools.map((spec) => spec.name),
  ['tide.offset']
);
console.log('ready');
