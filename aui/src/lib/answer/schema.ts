import { answerVersion, freeze, limits, type AnswerStatus } from './protocol.js';

type Schema = Record<string, unknown>;
const string = (maxLength: number) => ({ type: 'string', minLength: 1, maxLength });
const scalar = { type: 'number', minimum: -1e9, maximum: 1e9 };
const key = { ...string(48), pattern: '^[a-zA-Z][a-zA-Z0-9_-]*$' };
const label = string(120);
const unit = string(24);
const axis = { type: 'array', minItems: 2, maxItems: 2, items: scalar };
const value = { $ref: '#/$defs/expr' };

function block(type: string, props: Schema, optional: Schema = {}) {
  return {
    type: 'object',
    required: ['type', ...Object.keys(props)],
    properties: { type: { const: type }, ...props, ...optional },
    additionalProperties: false
  };
}

// JSON Schema describes the portable syntax. Ordering, decimal grids, cumulative
// budgets and bindings still need to be checked against the live answer.
const definitions = {
  expr: {
    oneOf: [
      scalar,
      { type: 'string', pattern: '^\\$[a-zA-Z][a-zA-Z0-9_-]{0,47}$' },
      { type: 'array', minItems: 2, maxItems: 2, prefixItems: [{ enum: ['sin', 'cos', 'abs'] }, value] },
      {
        type: 'array',
        minItems: 3,
        maxItems: 3,
        prefixItems: [{ enum: ['+', '-', '*', '/', 'min', 'max'] }, value, value]
      }
    ]
  },
  block: {
    oneOf: [
      block('text', { text: string(limits.source) }),
      block('notice', { reason: { enum: ['invalid', 'incomplete', 'limit'] } }),
      block(
        'slider',
        {
          id: key,
          label,
          min: scalar,
          max: scalar,
          step: { ...scalar, exclusiveMinimum: 0 },
          initial: scalar
        },
        { unit }
      ),
      block('metric', { label, value }, { unit }),
      block('plot', { label, domain: axis, range: axis, value }),
      block('image', { dataRef: key, alt: string(300) }),
      block('intervals', { dataRef: key, label }, { id: key }),
      block('detail', { selection: key, label })
    ]
  }
};

function schema(status?: AnswerStatus): Schema {
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $defs: definitions,
    type: 'object',
    additionalProperties: false,
    required: ['version', 'answerId', 'revision', 'status', 'blocks'],
    properties: {
      version: { const: answerVersion },
      answerId: { ...string(128), pattern: '^[a-zA-Z0-9][a-zA-Z0-9_.:-]*$' },
      revision: { type: 'integer', minimum: 1 },
      status: status ? { const: status } : { enum: ['streaming', 'complete', 'stopped', 'error'] },
      blocks: {
        type: 'array',
        minItems: status === 'streaming' ? 1 : 0,
        maxItems: 2 * limits.declarations + 2,
        items: { $ref: '#/$defs/block' }
      }
    }
  };
}

export const answerFrameSchema: Schema = freeze({
  ...schema(),
  if: { properties: { status: { const: 'streaming' } } },
  then: { properties: { blocks: { type: 'array', minItems: 1 } } }
});

/** Use only on a new SWP capability or revision. Each outcome carries a delta. */
export const answerContract = freeze({
  update: { mode: 'delta' as const, schema: schema('streaming') },
  output_schema: schema('complete')
});
