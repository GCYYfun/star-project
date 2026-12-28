/** The browser owns only a short-lived in-memory ledger. Persist writes on an authoritative peer. */
import { Contracts, selector } from './contracts.js';
import { assert, canonical, id, size } from './wire.js';
import type { Action, Envelope, Outcome, Payload } from './types.js';

export class RejectAction extends Error {}
export class CancelAction extends Error {}

type RecordEntry = { signature: string; history: Outcome[]; expires: number; bytes: number };
type Publish = (outcome: Outcome) => void;

export class Executor {
  private records = new Map<string, RecordEntry>();
  private active = 0;
  private lifetime = new AbortController();

  constructor(private readonly contracts: Contracts) {}

  close() {
    this.lifetime.abort();
    this.records.clear();
  }

  async run(packet: Envelope, publish: Publish) {
    const now = performance.now();
    let used = 0;
    for (const [key, item] of this.records) {
      if (item.expires <= now) this.records.delete(key);
      else used += item.bytes;
    }
    const { sender, recipient } = packet;
    const c = packet.payload.content;
    const actionId = c.action_id as string;
    const key = JSON.stringify([sender, recipient, actionId]);
    const signature = canonical(c);
    const previous = this.records.get(key);
    if (previous) {
      assert(previous.signature === signature, 'action_conflict');
      for (const item of previous.history) publish(item);
      return;
    }
    assert(this.active < 16 && this.records.size < 512 && used < 16 * 1024 * 1024, 'resource_limit');
    const record: RecordEntry = { signature, history: [], expires: Infinity, bytes: size(signature) };
    this.records.set(key, record);
    this.active++;
    const tool = this.contracts.tools.get(selector(recipient, c.name as string, c.revision as string));
    const append = (status: Outcome['status'], data: Payload) => {
      assert(record.expires === Infinity && !this.lifetime.signal.aborted, 'action_closed');
      const progress = status === 'accepted' || status === 'running';
      if (status === 'accepted' || status === 'rejected') assert(record.history.length === 0);
      assert(
        !progress || (record.history.length < 31 && record.bytes < 2 * 1024 * 1024),
        'resource_limit'
      );
      const item: Outcome = {
        outcome_id: id(),
        refs: [actionId],
        status,
        sequence: record.history.length,
        data
      };
      this.contracts.check(
        data,
        status === 'completed'
          ? tool?.spec.output_schema
          : status === 'running'
            ? tool?.spec.update?.schema
            : undefined
      );
      const raw = canonical(item);
      const length = size(raw);
      assert(length < 1044000, 'resource_limit');
      const snapshot: Outcome = JSON.parse(raw);
      record.history.push(snapshot);
      record.bytes += length;
      if (!progress) record.expires = performance.now() + 60000;
      publish(snapshot);
    };

    try {
      if (!tool) return append('rejected', { text: 'capability_not_found' });
      try {
        this.contracts.check(c.params, tool.spec.input_schema);
      } catch {
        return append('rejected', { text: 'data_schema_mismatch' });
      }
      const action: Action = {
        id: actionId,
        sender,
        recipient,
        intent: c.intent as string,
        signal: this.lifetime.signal,
        accepted: (text) => append('accepted', { text }),
        running: (data) => append('running', data)
      };
      try {
        const result = await tool.handle(action, c.params as Payload);
        append('completed', result);
      } catch (error) {
        // Errors after a recorded terminal cannot create a different terminal.
        if (record.expires !== Infinity || action.signal.aborted) return;
        if (error instanceof CancelAction)
          append('cancelled', { text: (error.message || 'cancelled').slice(0, 1024) });
        else if (error instanceof RejectAction)
          append(record.history.length ? 'failed' : 'rejected', {
            text: (error.message || 'rejected').slice(0, 1024)
          });
        else append('failed', { text: 'Tool execution failed.' });
      }
    } finally {
      this.active--;
    }
  }
}
