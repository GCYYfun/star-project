import {
  answerVersion,
  chatAnswerVersion,
  programAnswerVersion,
  sceneAnswerVersion,
  blockLimit,
  freeze,
  limits,
  type AnswerVersion,
  type AnswerStatus
} from './protocol.js';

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

function schema(status?: AnswerStatus, version: AnswerVersion = answerVersion): Schema {
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $defs:
      version === answerVersion
        ? definitions
        : {
            ...definitions,
            block: {
              oneOf: [
                ...definitions.block.oneOf,
                bars,
                ...(version === sceneAnswerVersion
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
                  : version === programAnswerVersion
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

function frameSchema(version: AnswerVersion): Schema {
  return freeze({
    ...schema(undefined, version),
    if: { properties: { status: { const: 'streaming' } } },
    then: { properties: { blocks: { type: 'array', minItems: 1 } } }
  });
}
export const answerFrameSchema = frameSchema(answerVersion);
export const chatAnswerFrameSchema = frameSchema(chatAnswerVersion);

/** Use only on a new SWP capability or revision. Each outcome carries a delta. */
export const answerContract = freeze({
  update: { mode: 'delta' as const, schema: schema('streaming') },
  output_schema: schema('complete')
});

export const chatAnswerContract = freeze({
  update: { mode: 'delta' as const, schema: schema('streaming', chatAnswerVersion) },
  output_schema: schema('complete', chatAnswerVersion)
});

export const programAnswerContract = freeze({
  update: { mode: 'delta' as const, schema: schema('streaming', programAnswerVersion) },
  output_schema: schema('complete', programAnswerVersion)
});
export const programAnswerFrameSchema = frameSchema(programAnswerVersion);

export const sceneAnswerContract = freeze({
  update: { mode: 'delta' as const, schema: schema('streaming', sceneAnswerVersion) },
  output_schema: schema('complete', sceneAnswerVersion)
});
export const sceneAnswerFrameSchema = frameSchema(sceneAnswerVersion);
