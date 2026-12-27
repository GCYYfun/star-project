#!/usr/bin/env node
// An isolated stdio peer for CI. Scripted chunks are selected by the test,
// never by user text. No installed model, account or network is used.
const { readFileSync, writeFileSync, existsSync, appendFileSync } = require('node:fs');
const { join } = require('node:path');
const { createInterface } = require('node:readline');
const { setTimeout: delay } = require('node:timers/promises');
const file = (name) => join(__dirname, name);
let plan, thread;
const event = (phase) => appendFileSync(file('phases'), process.pid + ' ' + phase + '\n');
const record = (name, value) => writeFileSync(file(plan.key + '.' + name), JSON.stringify(value));
const lines = createInterface({ input: process.stdin });
const send = (event) => process.stdout.write(JSON.stringify(event) + '\n');
const note = (method, params) =>
  send({ method, params: { threadId: 'test-thread', turnId: 'test-turn', ...params } });
const notifyItem = (type, id, phase) => note('item/started', { item: { type, id, phase } });
lines.once('close', () => {
  event('closed');
  if (plan) record('closed', true);
  process.exit(0);
});
lines.on('line', async (line) => {
  const { method, params, id } = JSON.parse(line);
  const ok = (result) => send({ id, result });
  switch (method) {
    case 'initialize':
      return ok({});
    case 'initialized':
      return;
    case 'config/read':
      return ok({ config: { mcp_servers: { extra: { enabled: true } } } });
    case 'thread/start':
      if (existsSync(file('fail-start'))) process.exit(2);
      event('prepared');
      thread = params;
      return ok({
        thread: { id: 'test-thread', ephemeral: params.ephemeral },
        model: params.model,
        modelProvider: params.modelProvider
      });
    case 'mcpServerStatus/list':
      // The plan can be written after startup. Bind it only at dispatch.
      plan = JSON.parse(readFileSync(file('plan.json'), 'utf8'));
      record('thread', thread);
      record('pid', process.pid);
      return ok({ data: [{ tools: plan.tools ? { example: {} } : {} }] });
    case 'turn/start': {
      event('turn');
      record('input', params);
      if (plan.holdAck) {
        record('waiting-ack', true);
        while (!existsSync(file(plan.key + '.release-ack'))) await delay(15);
      }
      ok({ turn: { id: 'test-turn' } });
      notifyItem('userMessage', 'user');
      notifyItem('agentMessage', 'preview', 'commentary');
      note('item/agentMessage/delta', { itemId: 'preview', delta: 'PRIVATE PREVIEW' });
      notifyItem('agentMessage', 'answer', 'final_answer');
      note('item/agentMessage/delta', { itemId: 'answer', turnId: 'different', delta: 'WRONG TURN' });
      for (const step of plan.steps) {
        if (typeof step === 'string') note('item/agentMessage/delta', { itemId: 'answer', delta: step });
        else if (step.wait) {
          record('waiting-' + step.wait, true);
          while (!existsSync(file(plan.key + '.release-' + step.wait))) await delay(15);
        } else if (step.fail) {
          note('turn/completed', {
            turn: { id: 'test-turn', status: 'failed', error: { message: 'PRIVATE DETAIL' } }
          });
          return;
        } else if (step.tool) {
          send({ id: 900, method: 'item/commandExecution/requestApproval', params: {} });
          return;
        }
      }
      return note('turn/completed', { turn: { id: 'test-turn', status: 'completed' } });
    }
    default:
      process.exit(2);
  }
});
