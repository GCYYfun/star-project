/** Watch state is connection scoped. The contracts cache retains historical schemas separately. */
import { Contracts, type Spec } from './contracts.js';
import { assert, id } from './wire.js';
import type {
  Admission,
  CapabilityDelta,
  CapabilityView,
  Catalog,
  ChangeHandler,
  Payload
} from './types.js';

type Ref = { name: string; revision: string; direction?: 'emits' | 'accepts' };
const key = (item: Ref) => JSON.stringify([item.name, item.revision, item.direction]);

function diff<T extends Spec>(before: T[], after: T[]) {
  const previous = new Set(before.map(key));
  const next = new Set(after.map(key));
  return {
    added: after.filter((item) => !previous.has(key(item))),
    removed: before.filter((item) => !next.has(key(item)))
  };
}

function update<T extends Spec>(before: T[], added: T[], removed: Ref[]) {
  const result = new Map(before.map((item) => [key(item), item]));
  for (const ref of removed) assert(result.delete(key(ref)), 'unknown_removal');
  for (const item of added) {
    assert(!result.has(key(item)), 'duplicate_capability');
    result.set(key(item), item);
  }
  return [...result.values()];
}

type Observation = { watch_id: string; handler?: ChangeHandler; view?: CapabilityView };

export class Watches {
  private readonly offered = new Map<string, CapabilityView>();
  private readonly observed = new Map<string, Observation>();
  private readonly visible: Admission['visible'];
  private readonly report: Admission['onWatchError'];

  constructor(
    private readonly contracts: Contracts,
    admission: Admission,
    private readonly request: (peer: string, method: string, input: Payload) => Promise<Payload>,
    private readonly send: (peer: string, change: CapabilityDelta) => void
  ) {
    this.visible = admission.visible;
    this.report = admission.onWatchError;
  }

  clear() {
    this.offered.clear();
    this.observed.clear();
  }

  catalog(peer: string): Catalog {
    const allowed = (item: Spec) => this.visible?.(peer, structuredClone(item)) ?? true;
    const { tools, events } = this.contracts.local;
    return { tools: tools.filter(allowed), events: events.filter(allowed) };
  }

  answer(peer: string, method: string, watch_id: string): Payload {
    if (method === 'unwatch') {
      if (this.offered.get(peer)?.watch_id === watch_id) this.offered.delete(peer);
      return { output: { watch_id } };
    }
    if (!this.offered.has(peer) && this.offered.size >= 64)
      return { error: { code: 'resource_limit', message: 'Too many observations.' } };
    const view = { watch_id, version: 0, ...this.catalog(peer) };
    this.offered.set(peer, view);
    return { output: view };
  }

  publish(peers: string[]) {
    const sent = new Map<string, CapabilityDelta>();
    for (const peer of peers.length ? new Set(peers) : this.offered.keys()) {
      const prev = this.offered.get(peer);
      if (!prev) continue;
      const catalog = this.catalog(peer);
      const tools = diff(prev.tools, catalog.tools);
      const events = diff(prev.events, catalog.events);
      if (!tools.added.length && !tools.removed.length && !events.added.length && !events.removed.length)
        continue;
      const delta = {
        watch_id: prev.watch_id,
        base_version: prev.version,
        version: prev.version + 1,
        added: { tools: tools.added, events: events.added },
        removed: {
          tools: tools.removed.map(({ name, revision }) => ({ name, revision })),
          events: events.removed.map(({ name, revision, direction }) => ({ name, revision, direction }))
        }
      };
      this.send(peer, delta);
      this.offered.set(peer, { ...catalog, watch_id: prev.watch_id, version: delta.version });
      sent.set(peer, structuredClone(delta));
    }
    return sent;
  }

  current(peer: string) {
    return structuredClone(this.observed.get(peer)?.view);
  }

  async watch(peer: string, handler?: ChangeHandler): Promise<CapabilityView> {
    const old = this.observed.get(peer);
    assert(old?.view || (!old && this.observed.size < 64), 'busy');
    const watch_id = id();
    const obs: Observation = { watch_id, handler };
    this.observed.set(peer, obs);
    try {
      // WebSocket frames are ordered. Process the response in the same turn
      // before a subsequent changed frame can be dispatched.
      const view = (await this.request(peer, 'watch', { watch_id })) as CapabilityView;
      assert(
        this.observed.get(peer) === obs && view.watch_id === watch_id && view.version === 0,
        'watch_mismatch'
      );
      this.contracts.learn(peer, [...view.tools, ...view.events]);
      obs.view = view;
      return structuredClone(view);
    } catch (err) {
      if (this.observed.get(peer) === obs) this.observed.delete(peer);
      throw err;
    }
  }

  async cancel(peer: string) {
    const obs = this.observed.get(peer);
    if (!obs) return;
    this.observed.delete(peer);
    const result = await this.request(peer, 'unwatch', { watch_id: obs.watch_id });
    assert(result.watch_id === obs.watch_id && !('version' in result), 'watch_mismatch');
  }

  receive(peer: string, delta: CapabilityDelta) {
    const obs = this.observed.get(peer);
    const prev = obs?.view;
    if (!obs || !prev || prev.watch_id !== delta.watch_id || delta.version <= prev.version) return;
    let next: CapabilityView;
    try {
      assert(prev.version === delta.base_version, 'version_gap');
      next = {
        watch_id: prev.watch_id,
        version: delta.version,
        tools: update(prev.tools, delta.added.tools, delta.removed.tools),
        events: update(prev.events, delta.added.events, delta.removed.events)
      };
      this.contracts.learn(peer, [...next.tools, ...next.events]);
    } catch (err) {
      this.report?.(peer, err);
      void this.watch(peer, obs.handler)
        .then((view) => obs.handler?.(peer, view, null))
        .catch((error) => this.report?.(peer, error));
      return;
    }
    obs.view = next;
    try {
      obs.handler?.(peer, structuredClone(next), structuredClone(delta));
    } catch (err) {
      this.report?.(peer, err);
    }
  }
}
