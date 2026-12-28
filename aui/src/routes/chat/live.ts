import { InteractiveRuntime } from '#lib/interactive/runtime/index.js';
import { sceneVersion, hasUIContent } from '#lib/interactive/protocol/index.js';
import { createChatHistory, receiveOutcome, type ChatQuestion } from '#lib/interactive/adapters/swp.js';
import { newAnswer, type Turn } from './conversation.js';
import catalog from './liveResources.json';

// Snapshot at send time so a follow-up sees the last visible values. Changing a
// control itself never calls the model and never shares an interaction trace.
function question(turn: Turn, turns: Turn[]): ChatQuestion {
  const history = turns
    .slice(0, turns.indexOf(turn))
    .flatMap((t) => (t.live && t.visual ? [{ user: t.text, answer: t.visual.snapshot }] : []));
  return { question: turn.text, assistant: turn.reasoning, history: createChatHistory(history) };
}

async function* outcomes(response: Response) {
  if (!response.body || !response.headers.get('content-type')?.startsWith('application/x-ndjson'))
    throw new Error('Missing stream');
  const reader = response.body.pipeThrough(new TextDecoderStream('utf-8', { fatal: true })).getReader();
  let buffer = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return;
      buffer += value;
      if (buffer.length > 1044000) throw new Error('Oversized frame');
      let index;
      while ((index = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 1);
        yield JSON.parse(line) as Parameters<typeof receiveOutcome>[1] & { sequence: number };
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export function createLiveRunner(render: (turn: Turn, final?: boolean) => void) {
  const active = new Map<Turn, AbortController>();
  function stop(turn: Turn) {
    const controller = active.get(turn);
    if (!controller) return;
    active.delete(turn);
    controller.abort();
    turn.visual?.interrupt();
    turn.answer.parts = [{ type: 'text', status: 'stopped', text: turn.visual?.snapshot.text ?? '' }];
    render(turn, true);
  }

  async function respond(turn: Turn, turns: Turn[]) {
    stop(turn);
    const controller = new AbortController();
    active.set(turn, controller);
    const id = 'chat-' + crypto.randomUUID();
    const runtime = new InteractiveRuntime(id, catalog, sceneVersion);
    turn.visual = runtime;
    turn.answer = newAnswer(turn.answer.conversationId, turn.reasoning);
    turn.live = { receipts: 0 };
    const trace = turn.live;
    const answer = turn.answer;
    const started = performance.now();
    const current = () => active.get(turn) === controller && turn.answer === answer;
    let failure = '连接中断，未收到最终结果。';
    try {
      const response = await fetch('/__aui/interactive', {
        method: 'POST',
        signal: controller.signal,
        headers: { 'content-type': 'application/json', 'x-aui-chat': '4' },
        body: JSON.stringify({ id, params: question(turn, turns) })
      });
      if (!response.ok) {
        if (response.status === 503) failure = '暂时无法连接模型，请稍后重试。';
        else if (response.status === 429) failure = '当前提问较多，请稍后重试。';
        else if (response.status === 400 || response.status === 403)
          failure = '问题未被接收，请检查内容和页面地址。';
        throw new Error('Submission failed');
      }
      for await (const outcome of outcomes(response)) {
        if (!current()) return;
        if (
          outcome.sequence !== trace.receipts ||
          outcome.sequence >= 32 ||
          (outcome.status === 'accepted' && outcome.sequence !== 0) ||
          !receiveOutcome(runtime, outcome)
        )
          throw new Error('Invalid outcome');
        trace.receipts++;
        if (outcome.status === 'accepted') continue;
        const snapshot = runtime.snapshot;
        if (snapshot.status === 'error') {
          failure =
            outcome.status === 'rejected'
              ? '这次提问未被接受，请调整问题后再试。'
              : '模型生成中断，请重试。';
          throw new Error('Provider failed');
        }
        if (trace.firstContentMs === undefined && hasUIContent(snapshot.items))
          trace.firstContentMs = Math.round(performance.now() - started);
        answer.parts = [{ type: 'text', text: snapshot.text, status: snapshot.status }];
        const done = snapshot.status !== 'streaming';
        render(turn, done);
        if (done) return;
      }
      throw new Error('Missing terminal');
    } catch {
      if (!current()) return;
      runtime.interrupt('error');
      answer.parts = [{ type: 'text', text: runtime.snapshot.text, status: 'error' }];
      trace.failure = failure;
      render(turn, true);
    } finally {
      if (current()) active.delete(turn);
    }
  }
  return {
    respond,
    stop,
    destroy: () => {
      for (const turn of active.keys()) stop(turn);
    }
  };
}
