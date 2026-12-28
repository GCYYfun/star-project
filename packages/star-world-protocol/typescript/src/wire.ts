/** Only JSON values with unambiguous object keys may reach a handler. */
import Ajv2020 from 'ajv/dist/2020.js';
import { document } from './schema.js';
import type { Envelope, Payload } from './types.js';

export const watchProtocol = 'swp.0.1.watch1.json';
export const protocol = 'swp.0.1.json';
export const id = () => crypto.randomUUID();
export const size = (raw: string) => encoder.encode(raw).byteLength;
const encoder = new TextEncoder();
const validator = new Ajv2020({ strict: false, ownProperties: true }).compile(document);
const scalar = (value: string) => !/[\uD800-\uDFFF]/u.test(value);

export function assert(ok: unknown, code = 'invalid_swp_message'): asserts ok {
  if (!ok) throw new Error(code);
}

export const dict = (v: unknown): v is Payload =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
export const nonempty = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

// JSON.parse has already checked the grammar. Walk only strings and containers
// to catch duplicate keys (including escaped aliases) before using its result.
function uniqueKeys(raw: string) {
  const stack: Array<Set<string> | null> = [];
  for (let i = 0; i < raw.length; i++) {
    const char = raw[i];
    if (char === '{') stack.push(new Set());
    else if (char === '[') stack.push(null);
    else if (char === '}' || char === ']') stack.pop();
    else if (char === '"') {
      const start = i++;
      while (raw[i] !== '"') i += raw[i] === '\\' ? 2 : 1;
      const keys = stack.at(-1);
      if (!keys) continue;
      let next = i + 1;
      while (/\s/.test(raw[next])) next++;
      if (raw[next] === ':') {
        const key = JSON.parse(raw.slice(start, i + 1));
        assert(!keys.has(key), 'duplicate_key');
        keys.add(key);
      }
    }
    assert(stack.length <= 65, 'too_deep');
  }
}

function safe(value: unknown, depth = 0) {
  assert(depth <= 64, 'too_deep');
  if (value === null || typeof value === 'boolean') return;
  if (typeof value === 'number') {
    assert(
      Number.isFinite(value) && (!Number.isInteger(value) || Number.isSafeInteger(value)),
      'invalid_number'
    );
    return;
  }
  if (typeof value === 'string') {
    assert(scalar(value), 'invalid_unicode');
    return;
  }
  if (Array.isArray(value)) {
    for (const entry of value) safe(entry, depth + 1);
    return;
  }
  assert(dict(value));
  const proto = Object.getPrototypeOf(value);
  assert(proto === null || proto === Object.prototype);
  for (const [key, item] of Object.entries(value)) {
    assert(scalar(key), 'invalid_unicode');
    safe(item, depth + 1);
  }
}

export function canonical(value: unknown): string {
  safe(value);
  return JSON.stringify(value, (_, v) =>
    dict(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, v[k]])
        )
      : v
  );
}

function validate(value: unknown): asserts value is Envelope {
  safe(value);
  assert(validator(value));
  const { type, content } = (value as Envelope).payload;
  if (type === 'changed') {
    assert(Number(content.version) === Number(content.base_version) + 1, 'invalid_version');
    const keys = new Set<string>();
    for (const group of [content.added, content.removed] as { tools: Payload[]; events: Payload[] }[]) {
      for (const spec of [...group.tools, ...group.events]) {
        const ref = JSON.stringify([spec.name, spec.revision, spec.direction]);
        assert(!keys.has(ref), 'duplicate_capability');
        keys.add(ref);
      }
    }
    assert(keys.size, 'empty_change');
  }
  if ((type === 'event' || type === 'outcome') && Array.isArray(content.refs)) {
    assert(!content.refs.includes(content[type + '_id']), 'self_reference');
  }
}

export function decode(raw: unknown) {
  assert(typeof raw === 'string' && raw.length <= 1048576 && size(raw) <= 1048576, 'invalid_size');
  const value: unknown = JSON.parse(raw);
  uniqueKeys(raw);
  validate(value);
  return value;
}

export function encode(packet: Envelope) {
  validate(packet);
  const raw = JSON.stringify(packet);
  assert(size(raw) <= 1048576, 'invalid_size');
  return raw;
}
