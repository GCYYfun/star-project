import Ajv2020 from 'ajv/dist/2020.js';
import type { ValidateFunction } from 'ajv';
import type { Admission, Catalog, EventContract, ToolBinding, ToolContract, Payload } from './types.js';
import { assert, canonical, dict, encode, id } from './wire.js';

export type Spec = EventContract | ToolContract;
export type Direction = EventContract['direction'];

export function selector(peer: string, name: string, revision: string, direction?: Direction) {
  return JSON.stringify([peer, name, revision, direction ?? null]);
}

export function key(peer: string, spec: Spec) {
  return selector(peer, spec.name, spec.revision, 'direction' in spec ? spec.direction : undefined);
}

const textSchema = {
  type: 'object',
  required: ['text'],
  properties: { text: { type: 'string', minLength: 1 } },
  additionalProperties: false
};

/** Pin learned capabilities per owner and revision, without sharing mutable values with callers. */
export class Contracts {
  readonly local: Catalog;
  readonly tools = new Map<string, ToolBinding>();
  private readonly validators = new Map<string, ValidateFunction>();
  private readonly known = new Map<string, string>();
  private readonly ajv = new Ajv2020({
    strict: false,
    ownProperties: true,
    addUsedSchema: false,
    validateFormats: false
  });

  constructor(admission: Admission) {
    const owner = admission.identity;
    const tools = admission.tools ?? [];
    const events = [...admission.accepts, ...(admission.emits ?? [])];
    assert(
      admission.accepts.every((s) => s.direction === 'accepts') &&
        (admission.emits ?? []).every((s) => s.direction === 'emits')
    );
    this.local = JSON.parse(canonical({ tools: tools.map((t) => t.spec), events }));
    // Validate the whole public catalog before advertising it, including its maximum size.
    encode({
      id: id(),
      sender: owner,
      recipient: owner,
      type: 'capability',
      payload: {
        type: 'response',
        content: { request_id: id(), output: this.local }
      }
    });
    this.learn(owner, [...this.local.tools, ...this.local.events]);
    this.local.tools.forEach((spec, index) => {
      const handle = tools[index].handle;
      assert(typeof handle === 'function');
      this.tools.set(key(owner, spec), { spec, handle });
      this.compile(spec.input_schema);
      this.compile(spec.output_schema);
      this.compile(spec.update?.schema);
    });
    for (const event of this.local.events) this.compile(event.schema);
  }

  private compile(schema: Payload = textSchema) {
    const key = canonical(schema);
    let check = this.validators.get(key);
    if (!check) {
      assert(schema.type === 'object' && this.validators.size < 256, 'schema_limit');
      check = this.ajv.compile(schema);
      this.validators.set(key, check);
    }
    return check;
  }

  check(value: unknown, schema?: Payload) {
    assert(dict(value) && this.compile(schema)(value), 'data_schema_mismatch');
  }

  learn(peer: string, specs: Spec[]) {
    const incoming = new Map<string, string>();
    for (const spec of specs) {
      const name = key(peer, spec);
      assert(!incoming.has(name), 'duplicate_capability');
      const value = canonical(spec);
      const cached = this.known.get(name);
      assert(cached === undefined || cached === value, 'revision_conflict');
      incoming.set(name, value);
    }
    for (const [name, value] of incoming) this.known.set(name, value);
    while (this.known.size > 512) this.known.delete(this.known.keys().next().value!);
  }

  find(key: string): Spec | undefined {
    const raw = this.known.get(key);
    if (raw) return JSON.parse(raw);
  }

  event(name: string, revision: string, direction: Direction) {
    const local = this.local.events.find(
      (e) => e.direction === direction && e.revision === revision && e.name === name
    );
    assert(local, 'capability_not_found');
    return local;
  }
}
