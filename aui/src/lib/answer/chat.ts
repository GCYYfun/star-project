import {
  chatAnswerVersion,
  keys,
  record,
  validKey,
  validText,
  type AnswerResources
} from './protocol.js';
import { createAnswerPrompt } from './prompt.js';
import { chatAnswerContract } from './schema.js';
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
    value.history.length <= 4 &&
    Array.from(value.history).every(
      (pair) =>
        record(pair) &&
        keys(pair, 'user assistant') &&
        validText(pair.user, 2048) &&
        validText(pair.assistant, 2048)
    )
  );
}

/** SWP revision 2. Only host-authored context can augment the instructions. */
export function createChatAnswerTool(
  generate: (request: ChatGeneration) => AsyncIterable<string> | Iterable<string>,
  contextFor: (request: AnswerRequest & ChatQuestion) => {
    resources?: AnswerResources;
    instructions?: string;
  } = () => ({})
) {
  return {
    spec: {
      name: 'assistant.answer',
      description: '以文字、数据图或交互图解回答问题',
      revision: '2',
      input_schema: input,
      ...chatAnswerContract
    },
    handle(
      action: Parameters<typeof streamAnswer>[0] & { sender: string; accepted(text: string): void },
      params: Record<string, unknown>
    ) {
      action.signal.throwIfAborted();
      if (!isChatQuestion(params)) throw new TypeError('Invalid chat question');
      const request = { ...params, answerId: action.id, sender: action.sender, signal: action.signal };
      const context = contextFor(request);
      const instructions = [
        context.instructions,
        createAnswerPrompt(context.resources, chatAnswerVersion)
      ]
        .filter(Boolean)
        .join('\n');
      action.accepted('正在生成回答');
      return streamAnswer(action, generate({ ...request, instructions }), chatAnswerVersion);
    }
  };
}
