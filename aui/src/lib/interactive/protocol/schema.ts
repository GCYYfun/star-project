import {
  baseVersion,
  chatVersion,
  programVersion,
  sceneVersion,
  blockLimit,
  freeze,
  limits,
  type UIVersion,
  type UIStatus
} from './wire.js';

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

const bars = block(
  'bars',
  {
    label,
    items: {
      type: 'array',
      minItems: 2,
      maxItems: limits.bars,
      items: {
        type: 'object',
        required: ['label', 'value'],
        properties: { label: string(48), value: scalar },
        additionalProperties: false
      }
    }
  },
  { unit }
);

function schema(status?: UIStatus, version: UIVersion = baseVersion): Schema {
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $defs:
      version === baseVersion
        ? definitions
        : {
            ...definitions,
            block: {
              oneOf: [
                ...definitions.block.oneOf,
                bars,
                ...(version === sceneVersion
                  ? [
                      block('building', { label }),
                      block(
                        'stage',
                        {
                          label,
                          index: { type: 'integer', minimum: 1, maximum: limits.stages },
                          source: string(limits.program)
                        },
                        { caption: label }
                      ),
                      block('app', { label, source: { type: 'string', maxLength: limits.program } })
                    ]
                  : version === programVersion
                    ? [
                        block('building', { label }),
                        block('app', { label, source: string(limits.program) })
                      ]
                    : [])
              ]
            }
          },
    type: 'object',
    additionalProperties: false,
    required: ['version', 'answerId', 'revision', 'status', 'blocks'],
    properties: {
      version: { const: version },
      answerId: { ...string(128), pattern: '^[a-zA-Z0-9][a-zA-Z0-9_.:-]*$' },
      revision: { type: 'integer', minimum: 1 },
      status: status ? { const: status } : { enum: ['streaming', 'complete', 'stopped', 'error'] },
      blocks: {
        type: 'array',
        minItems: status === 'streaming' ? 1 : 0,
        maxItems: blockLimit(version),
        items: { $ref: '#/$defs/block' }
      }
    }
  };
}

function frameSchema(version: UIVersion): Schema {
  return freeze({
    ...schema(undefined, version),
    if: { properties: { status: { const: 'streaming' } } },
    then: { properties: { blocks: { type: 'array', minItems: 1 } } }
  });
}
export const baseFrameSchema = frameSchema(baseVersion);
export const chatFrameSchema = frameSchema(chatVersion);

/** Use only on a new SWP capability or revision. Each outcome carries a delta. */
export const baseContract = freeze({
  update: { mode: 'delta' as const, schema: schema('streaming') },
  output_schema: schema('complete')
});

export const chatContract = freeze({
  update: { mode: 'delta' as const, schema: schema('streaming', chatVersion) },
  output_schema: schema('complete', chatVersion)
});

export const programContract = freeze({
  update: { mode: 'delta' as const, schema: schema('streaming', programVersion) },
  output_schema: schema('complete', programVersion)
});
export const programFrameSchema = frameSchema(programVersion);

export const sceneContract = freeze({
  update: { mode: 'delta' as const, schema: schema('streaming', sceneVersion) },
  output_schema: schema('complete', sceneVersion)
});
export const sceneFrameSchema = frameSchema(sceneVersion);
