import {
  chatAnswerVersion,
  programAnswerVersion,
  sceneAnswerVersion,
  type ChatAnswerVersion,
  keys,
  record,
  validKey,
  validText,
  type AnswerResources,
  type AnswerSnapshot
} from './protocol.js';
import { createAnswerPrompt } from './prompt.js';
import { describe } from './project.js';
import { chatAnswerContract, programAnswerContract, sceneAnswerContract } from './schema.js';
import { streamAnswer, type AnswerRequest } from './swp.js';

export type ChatQuestion = {
  question: string;
  assistant: string;
  history: readonly { user: string; assistant: string }[];
};
export type ChatGeneration = ChatQuestion & AnswerRequest & { instructions: string };

const excerpt = { type: 'string', minLength: 1, maxLength: 2048 };
const input = {
  type: 'object',
  required: ['question', 'assistant', 'history'],
  additionalProperties: false,
  properties: {
    question: { ...excerpt, maxLength: 8192 },
    assistant: { ...excerpt, maxLength: 48, pattern: '^[a-zA-Z][a-zA-Z0-9_-]*$' },
    history: {
      type: 'array',
      maxItems: 4,
      items: {
        type: 'object',
        required: ['user', 'assistant'],
        properties: { user: excerpt, assistant: excerpt },
        additionalProperties: false
      }
    }
  }
};

export function isChatQuestion(value: unknown): value is ChatQuestion {
  return (
    record(value) &&
    keys(value, 'question assistant history') &&
    validText(value.question, 8192) &&
    !!value.question.trim() &&
    validKey(value.assistant) &&
    Array.isArray(value.history) &&
    value.history.length <= input.properties.history.maxItems &&
    Array.from(value.history).every(
      (pair) =>
        record(pair) &&
        keys(pair, 'user assistant') &&
        validText(pair.user, excerpt.maxLength) &&
        validText(pair.assistant, excerpt.maxLength)
    )
  );
}

function prefix(text: string, length: number) {
  return text.slice(0, length).replace(/[\uD800-\uDBFF]$/, '');
}

function answerExcerpt(answer: AnswerSnapshot) {
  const limit = excerpt.maxLength;
  if (answer.text.length <= limit) return answer.text;

  // A long introduction can otherwise push every control out of the prompt.
  // Keep whole readings in priority order. Never cut a number or a slot in half.
  const controls: string[] = [];
  const metrics: string[] = [];
  const rest: string[] = [];
  for (const item of answer.items) {
    if (item.type === 'slider' || item.type === 'app') controls.push(describe(item));
    else if (item.type === 'intervals' && item.current) {
      const slots = item.slots.filter((slot) => slot.id === item.current);
      controls.push(describe({ ...item, slots }));
    } else if (item.type === 'metric') metrics.push(describe(item));
    else rest.push(describe(item));
  }
  let pinned = '';
  for (const row of [...controls, ...metrics]) {
    if (pinned.length + row.length + 2 <= limit) pinned += row + '\n';
  }
  return pinned + prefix(rest.join('\n'), limit - pinned.length - 1) + '…';
}

/** Pass only turns visible to the current conversation, in chronological order. */
export function createChatHistory(
  turns: readonly { user: string; answer: AnswerSnapshot }[]
): ChatQuestion['history'] {
  const history: ChatQuestion['history'][number][] = [];
  for (let i = turns.length - 1; i >= 0 && history.length < input.properties.history.maxItems; i--) {
    const { user, answer } = turns[i];
    if (answer.status !== 'complete' || !answer.text.trim() || !user.trim()) continue;
    history.unshift({ user: prefix(user, excerpt.maxLength), assistant: answerExcerpt(answer) });
  }
  return history;
}

type ChatContext = { resources?: AnswerResources; instructions?: string };

/** Shared by the Agent and hosts preparing a thread with fixed public instructions. */
export function createChatInstructions(
  context: ChatContext = {},
  version: ChatAnswerVersion = chatAnswerVersion
): string {
  return [context.instructions, createAnswerPrompt(context.resources, version)]
    .filter(Boolean)
    .join('\n');
}

/** SWP revision 2 by default. Only host-authored context can augment the instructions. */
export function createChatAnswerTool(
  generate: (request: ChatGeneration) => AsyncIterable<string> | Iterable<string>,
  contextFor: (request: AnswerRequest & ChatQuestion) => ChatContext = () => ({}),
  version: ChatAnswerVersion = chatAnswerVersion
) {
  const scene = version === sceneAnswerVersion;
  const programs = version === programAnswerVersion;
  if (!scene && !programs && version !== chatAnswerVersion)
    throw new TypeError('Unsupported chat version');
  return {
    spec: {
      name: 'assistant.answer',
      description: '以文字、数据图或交互图解回答问题',
      revision: scene ? '4' : programs ? '3' : '2',
      input_schema: input,
      ...(scene ? sceneAnswerContract : programs ? programAnswerContract : chatAnswerContract)
    },
    handle(
      action: Parameters<typeof streamAnswer>[0] & { sender: string; accepted(text: string): void },
      params: Record<string, unknown>
    ) {
      action.signal.throwIfAborted();
      if (!isChatQuestion(params)) throw new TypeError('Invalid chat question');
      const request = { ...params, answerId: action.id, sender: action.sender, signal: action.signal };
      const instructions = createChatInstructions(contextFor(request), version);
      action.accepted('正在生成回答');
      return streamAnswer(action, generate({ ...request, instructions }), version);
    }
  };
}
