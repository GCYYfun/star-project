/** SWP JSON 0.1 full-duplex WebSocket SDK. Each call is pinned to a discovered contract. */
import { Contracts, key, selector, type Spec, type Direction } from './contracts.js';
import { Watches } from './watch.js';
import { watchProtocol } from './wire.js';
import { Executor } from './execution.js';
import { assert, canonical, decode, dict, encode, id, nonempty, protocol, size } from './wire.js';
import type {
  Admission,
  Catalog,
  CapabilityDelta,
  ChangeHandler,
  Envelope,
  EventContract,
  Outcome,
  Payload,
  Receiver,
  ToolContract
} from './types.js';

export type * from './types.js';
export { RejectAction, CancelAction } from './execution.js';
export { protocol, decode, encode } from './wire.js';

type Pending = {
  peer: string;
  id: string;
  family: Envelope['type'];
  receive: (data: Payload) => void;
  reject: (error: Error) => void;
};

export class Connection {
  readonly identity: string;
  private readonly router: string;
  private readonly contracts: Contracts;
  private readonly watches: Watches;
  private readonly executor: Executor;
  private readonly discovering = new Map<string, Promise<Spec>>();
  private readonly pending = new Map<string, Pending>();
  private readonly seen = new Map<string, string>();
  private events = Promise.resolve();
  private queued = 0;
  private admitted = false;

  private constructor(
    private readonly ws: WebSocket,
    admission: Admission,
    private readonly receive: Receiver
  ) {
    this.identity = admission.identity;
    this.router = admission.router ?? 'router';
    this.contracts = new Contracts(admission);
    this.executor = new Executor(this.contracts);
    this.watches = new Watches(
      this.contracts,
      admission,
      (peer, method, input) => this.request(peer, 'capability', method, input),
      (peer, delta) => this.send(peer, 'capability', 'changed', delta)
    );
    ws.onmessage = (e) => {
      try {
        this.handle(decode(e.data));
      } catch {
        ws.close(4002, 'Malformed SWP envelope');
      }
    };
    ws.addEventListener('close', () => {
      this.admitted = false;
      this.executor.close();
      this.watches.clear();
      for (const item of this.pending.values()) item.reject(new Error('outcome_unknown'));
    });
  }

  static async connect(
    url: string,
    admission: Admission,
    receive: Receiver = () => {},
    onClose?: () => void
  ) {
    const ws = new WebSocket(url, admission.capabilityWatch ? [watchProtocol, protocol] : protocol);
    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          ws.close();
          reject(new Error('connect_timeout'));
        }, 5000);
        ws.onopen = () => {
          clearTimeout(timer);
          resolve();
        };
        ws.onclose = () => {
          clearTimeout(timer);
          reject(new Error('disconnected'));
        };
      });
      assert(ws.protocol === protocol || (admission.capabilityWatch && ws.protocol === watchProtocol));
      const conn = new Connection(ws, admission, receive);
      const result = await conn.request(conn.router, 'system', 'connect', { token: admission.ticket });
      assert(result.version === '0.1' && ws.readyState === WebSocket.OPEN);
      conn.admitted = true;
      ws.onclose = onClose ?? null;
      return conn;
    } catch (err) {
      ws.close();
      throw err;
    }
  }

  close() {
    this.ws.close();
  }

  private send(
    recipient: string,
    type: Envelope['type'],
    verb: string,
    content: Payload,
    envelopeId: string = id()
  ) {
    const raw = encode({
      id: envelopeId,
      sender: this.identity,
      recipient,
      type,
      payload: { type: verb, content }
    });
    if (this.ws.readyState !== WebSocket.OPEN || this.ws.bufferedAmount + size(raw) > 4194304)
      throw new Error('not_forwarded');
    this.ws.send(raw);
  }

  private exchange<T>(
    peer: string,
    family: Envelope['type'],
    verb: string,
    key: string,
    content: Payload,
    parse: (c: Payload) => T | undefined
  ) {
    return new Promise<T>((resolve, reject) => {
      assert(this.pending.size < 64 && !this.pending.has(key), 'busy');
      const envelope = id();
      const timer = setTimeout(() => fail(new Error('outcome_unknown')), 12000);
      const clear = () => {
        clearTimeout(timer);
        this.pending.delete(key);
      };
      const fail = (error: Error) => {
        clear();
        reject(error);
      };
      this.pending.set(key, {
        peer,
        id: envelope,
        family,
        reject: fail,
        receive: (c) => {
          try {
            const result = parse(c);
            if (result !== undefined) {
              clear();
              resolve(result);
            }
          } catch (err) {
            fail(err as Error);
          }
        }
      });
      try {
        this.send(peer, family, verb, content, envelope);
      } catch (err) {
        fail(err as Error);
      }
    });
  }

  private request(peer: string, family: 'system' | 'capability', method: string, input: Payload) {
    const key = id();
    return this.exchange(peer, family, 'request', key, { request_id: key, method, input }, (c) => {
      if (dict(c.error)) throw new Error(String(c.error.code));
      assert(dict(c.output));
      return c.output;
    });
  }

  get watchEnabled() {
    return this.ws.protocol === watchProtocol;
  }

  watchCapabilities(peer: string, handler?: ChangeHandler) {
    assert(this.watchEnabled, 'unsupported_operation');
    return this.watches.watch(peer, handler);
  }

  unwatchCapabilities(peer: string) {
    return this.watches.cancel(peer);
  }
  watchedCapabilities(peer: string) {
    return this.watches.current(peer);
  }
  publishCapabilities(...peers: string[]) {
    return this.watches.publish(peers);
  }

  async listCapabilities(peer: string) {
    const result = await this.request(peer, 'capability', 'list', {});
    assert(!('watch_id' in result) && Array.isArray(result.tools) && Array.isArray(result.events));
    const catalog = result as Catalog;
    this.contracts.learn(peer, [...catalog.tools, ...catalog.events]);
    return catalog;
  }

  async getCapability(peer: string, kind: 'tool', name: string, revision: string): Promise<ToolContract>;
  async getCapability(
    peer: string,
    kind: 'event',
    name: string,
    revision: string,
    direction: Direction
  ): Promise<EventContract>;
  async getCapability(
    peer: string,
    kind: 'tool' | 'event',
    name: string,
    revision: string,
    direction?: Direction
  ) {
    assert((kind === 'event') === Boolean(direction));
    const ref = selector(peer, name, revision, direction);
    const known = this.contracts.find(ref);
    if (known) return known;
    let pending = this.discovering.get(ref);
    if (!pending) {
      const query = direction ? { kind, name, revision, direction } : { kind, name, revision };
      pending = this.request(peer, 'capability', 'get', query)
        .then((result) => {
          const spec = result.contract as Spec;
          assert(dict(spec) && key(peer, spec) === ref, 'mismatched_capability');
          this.contracts.learn(peer, [spec]);
          return spec;
        })
        .finally(() => this.discovering.delete(ref));
      this.discovering.set(ref, pending);
    }
    return structuredClone(await pending);
  }

  async call(
    peer: string,
    name: string,
    revision: string,
    intent: string,
    params: Payload,
    options: { actionId?: string; onUpdate?: (o: Outcome) => void } = {}
  ) {
    const snapshot = JSON.parse(canonical(params));
    const actionId = options.actionId ?? id();
    const tool = await this.getCapability(peer, 'tool', name, revision);
    this.contracts.check(snapshot, tool.input_schema);
    const history: string[] = [];
    const ids = new Set<string>();
    return this.exchange<Outcome>(
      peer,
      'message',
      'action',
      actionId,
      { action_id: actionId, name, revision, intent, params: snapshot },
      (c) => {
        const o = c as Outcome;
        assert(o.sequence < 32);
        if (o.sequence < history.length) {
          assert(canonical(c) === history[o.sequence], 'outcome_conflict');
          return;
        }
        assert(o.sequence === history.length && !ids.has(o.outcome_id), 'sequence_error');
        this.contracts.check(
          o.data,
          o.status === 'completed'
            ? tool.output_schema
            : o.status === 'running'
              ? tool.update?.schema
              : undefined
        );
        history.push(canonical(c));
        ids.add(o.outcome_id);
        if (o.status === 'accepted' || o.status === 'running') {
          options.onUpdate?.(o);
          return;
        }
        return o;
      }
    );
  }

  async emitEvent(
    peer: string,
    name: string,
    revision: string,
    data: Payload,
    options: { refs?: string[]; eventId?: string } = {}
  ) {
    const declaration = this.contracts.event(name, revision, 'emits');
    const value = JSON.parse(canonical(data));
    const eventId = options.eventId ?? id();
    const refs = options.refs === undefined ? {} : { refs: [...options.refs] };
    this.contracts.check(value, declaration.schema);
    const remote = await this.getCapability(peer, 'event', name, revision, 'accepts');
    this.contracts.check(value, remote.schema);
    this.send(peer, 'message', 'event', { event_id: eventId, name, revision, data: value, ...refs });
    return eventId;
  }

  private answer(peer: string, c: Payload) {
    const query = c.input as Payload;
    const send = (value: Payload) =>
      this.send(peer, 'capability', 'response', { request_id: c.request_id, ...value });
    if (c.method === 'watch' || c.method === 'unwatch') {
      assert(this.watchEnabled, 'unsupported_operation');
      return send(this.watches.answer(peer, c.method, String(query.watch_id)));
    }
    const catalog = this.watches.catalog(peer);
    if (c.method === 'list') return send({ output: catalog });
    const contract =
      query.kind === 'tool'
        ? catalog.tools.find((t) => t.name === query.name && t.revision === query.revision)
        : catalog.events.find(
            (e) =>
              e.name === query.name && e.revision === query.revision && e.direction === query.direction
          );
    if (contract) return send({ output: { contract } });
    return send({ error: { code: 'capability_not_found', message: 'No such capability.' } });
  }

  private async event(sender: string, c: Payload) {
    assert(nonempty(c.event_id) && nonempty(c.name) && nonempty(c.revision) && dict(c.data));
    const local = this.contracts.event(c.name, c.revision, 'accepts');
    this.contracts.check(c.data, local.schema);
    const remote = await this.getCapability(sender, 'event', c.name, c.revision, 'emits');
    this.contracts.check(c.data, remote.schema);
    const key = JSON.stringify([sender, c.event_id]);
    const digest = canonical(c);
    if (this.seen.has(key)) {
      assert(this.seen.get(key) === digest, 'event_conflict');
      return;
    }
    if (this.seen.size === 128) this.seen.delete(this.seen.keys().next().value!);
    this.seen.set(key, digest);
    await this.receive({
      id: c.event_id,
      sender,
      name: c.name,
      revision: c.revision,
      data: c.data,
      refs: (c.refs ?? []) as string[]
    });
  }

  private decline(packet: Envelope, error: unknown) {
    if (this.ws.readyState !== WebSocket.OPEN) return;
    const code =
      error instanceof Error &&
      [
        'resource_limit',
        'action_conflict',
        'event_conflict',
        'capability_not_found',
        'data_schema_mismatch'
      ].includes(error.message)
        ? error.message
        : 'handler_error';
    this.send(packet.sender, 'system', 'delivery_error', {
      related_envelope_id: packet.id,
      error: { code, message: 'Envelope was declined.' }
    });
  }

  private handle(p: Envelope) {
    assert(p.recipient === this.identity);
    const { type: verb, content: c } = p.payload;
    if (!this.admitted) assert(p.type === 'system' && p.sender === this.router && verb === 'response');
    if (p.type === 'capability' && verb === 'changed') {
      assert(this.watchEnabled, 'unsupported_operation');
      return this.watches.receive(p.sender, c as CapabilityDelta);
    }
    if (p.type === 'capability' && verb === 'request') return this.answer(p.sender, c);
    if (p.type === 'system' && (verb === 'route_error' || verb === 'delivery_error')) {
      const pending = [...this.pending.values()].find((item) => item.id === c.related_envelope_id);
      if (!pending) return;
      assert(p.sender === (verb === 'route_error' ? this.router : pending.peer) && dict(c.error));
      pending.reject(new Error(String(c.error.code)));
      return;
    }
    if (p.type === 'message' && verb === 'event') {
      if (this.queued >= 64) return this.decline(p, new Error('resource_limit'));
      this.queued++;
      this.events = this.events
        .then(() => this.event(p.sender, c))
        .catch((error) => this.decline(p, error))
        .catch(() => this.ws.close(4002, 'Invalid event'))
        .finally(() => this.queued--);
      return;
    }
    if (p.type === 'message' && verb === 'action') {
      void this.executor
        .run(p, (item) => this.send(p.sender, 'message', 'outcome', item))
        .catch((error) => this.decline(p, error))
        .catch(() => this.ws.close(4002, 'Cannot publish response'));
      return;
    }
    const outcome = p.type === 'message' && verb === 'outcome';
    assert(outcome || verb === 'response');
    const correlation = outcome ? (c.refs as string[])[0] : c.request_id;
    assert(nonempty(correlation));
    const pending = this.pending.get(correlation);
    if (!pending) return;
    assert(pending.peer === p.sender && pending.family === p.type);
    pending.receive(c);
  }
}
