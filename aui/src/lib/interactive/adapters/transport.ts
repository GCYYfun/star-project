import { StreamingCompiler } from '../compiler.js';
import {
  hasUIContent,
  limits,
  record,
  baseVersion,
  sceneVersion,
  type UIVersion,
  type UIFrame,
  type UIResources
} from '../protocol/wire.js';
import type { InteractiveRuntime } from '../runtime/index.js';
import { baseContract } from '../protocol/schema.js';
import { createInteractivePrompt } from '../prompt.js';

type Action = {
  readonly id: string;
  readonly signal: AbortSignal;
  running(data: UIFrame): void;
};

const initialBatches = [0, 8, 16, 32, 64, 128];

/** Use with one SWP action, reserving an optional accepted outcome and the terminal outcome. */
export async function streamFrames(
  action: Action,
  source: AsyncIterable<string> | Iterable<string>,
  version: UIVersion = baseVersion
): Promise<UIFrame> {
  const compiler = new StreamingCompiler(action.id, version);
  let buffer = '';
  let received = 0;
  let sent = 0;
  const live = version !== baseVersion;
  // Reserve one receipt for the header, each possible stage and the
  // closing delta, even after a long introduction of tiny text chunks.
  let reserve = version === sceneVersion ? limits.stages + 2 : 0;
  let waitingForContent = live;
  let leadingSpace = live;
  let flushed = performance.now();
  action.signal.throwIfAborted();
  for await (const part of source) {
    action.signal.throwIfAborted();
    const next = part.slice(0, limits.source + 1 - received);
    buffer += next;
    received += next.length;
    if (received > limits.source) break;
    // Leading whitespace and notices are not the first readable answer. Do not
    // make the next glyph wait for punctuation, a full batch or another delta.
    if (leadingSpace && !next.trim()) continue;
    leadingSpace = false;
    // Grow batches gradually to preserve the SWP progress budget for later controls.
    const batch = live ? (sent < 12 ? 32 : sent < 22 ? 96 : 256) : (initialBatches[sent] ?? 256);
    const sentence = sent < (live ? 16 : initialBatches.length) && /[。！？!?]|\.(?:\s|$)/.test(next);
    const elapsed = live && sent < 18 && performance.now() - flushed > 140;
    if (
      sent < 30 &&
      (waitingForContent ||
        !sent ||
        buffer.length >= batch ||
        elapsed ||
        sentence ||
        next.includes('\n'))
    ) {
      const frame = compiler.push(buffer, { waitForScene: reserve > 0 && sent >= 30 - reserve });
      buffer = '';
      if (frame) {
        if (waitingForContent && hasUIContent(frame.blocks)) waitingForContent = false;
        if (reserve) {
          for (const b of frame.blocks) {
            if (b.type === 'building') reserve = limits.stages + 1;
            if (b.type === 'stage') reserve = limits.stages - b.index + 1;
            if (b.type === 'app') reserve = 0;
          }
        }
        action.running(frame);
        sent++;
        flushed = performance.now();
      }
    }
  }
  action.signal.throwIfAborted();
  return compiler.finish('complete', buffer)!;
}

export type UIRequest = {
  answerId: string;
  sender: string;
  signal: AbortSignal;
  question: string;
};

/** A ready-to-register SWP provider. The host supplies the model and the per-request resource policy. */
export function createInteractiveTool(
  generate: (request: UIRequest & { instructions: string }) => AsyncIterable<string> | Iterable<string>,
  resourcesFor?: (request: UIRequest) => UIResources
) {
  return {
    spec: {
      name: 'assistant.answer',
      description: '在回答中显示本地可交互的图文内容',
      revision: '1',
      input_schema: {
        type: 'object',
        required: ['question'],
        properties: { question: { type: 'string', minLength: 1, maxLength: 8192 } },
        additionalProperties: false
      },
      ...baseContract
    },
    handle(
      action: Action & { sender: string; accepted(text: string): void },
      params: Record<string, unknown>
    ) {
      action.signal.throwIfAborted();
      if (
        typeof params.question !== 'string' ||
        !params.question.trim() ||
        params.question.length > 8192
      )
        throw new TypeError('Invalid answer question');
      const request = {
        answerId: action.id,
        sender: action.sender,
        signal: action.signal,
        question: params.question
      };
      const instructions = createInteractivePrompt(resourcesFor?.(request));
      action.accepted('正在生成回答');
      return streamFrames(action, generate({ ...request, instructions }));
    }
  };
}

type Outcome = { status: string; refs: readonly string[]; data: unknown };

/** SWP authenticates and sequences the action. AUI checks the answer stream inside its data. */
export function receiveOutcome(
  runtime: Pick<InteractiveRuntime, 'snapshot' | 'receive' | 'interrupt'>,
  outcome: Outcome
): boolean {
  if (
    runtime.snapshot.status !== 'streaming' ||
    !Array.isArray(outcome.refs) ||
    outcome.refs.length !== 1 ||
    outcome.refs[0] !== runtime.snapshot.answerId
  )
    return false;
  switch (outcome.status) {
    case 'accepted':
      return runtime.snapshot.revision === 0;
    case 'running':
    case 'completed': {
      const data = outcome.data;
      return (
        record(data) &&
        data.status === (outcome.status === 'running' ? 'streaming' : 'complete') &&
        runtime.receive(data)
      );
    }
    case 'cancelled':
      runtime.interrupt('stopped');
      return true;
    case 'rejected':
    case 'failed':
      runtime.interrupt('error');
      return true;
    default:
      return false;
  }
}
