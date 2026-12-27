import {
  AnswerRuntime,
  chatAnswerVersion,
  receiveAnswer,
  type ChatQuestion
} from '#lib/answer/index.js';
import type { Turn } from './conversation.js';
import catalog from './liveResources.json';

function excerpt(text: string) {
  return text.slice(0, 2048).replace(/[\uD800-\uDBFF]$/, '');
}

// Snapshot at send time so a follow-up sees the last visible values. Changing a
// control itself never calls the model and never shares an interaction trace.
function question(turn: Turn, turns: Turn[]): ChatQuestion {
  const history = turns
    .slice(0, turns.indexOf(turn))
    .filter((t) => t.answer.phase === 'completed' && t.answer.live && t.visual?.snapshot.text.trim())
    .slice(-4)
    .map((t) => ({ user: excerpt(t.text), assistant: excerpt(t.visual!.snapshot.text) }));
  return { question: turn.text, assistant: turn.assistant, history };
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
        yield JSON.parse(line) as Parameters<typeof receiveAnswer>[1] & { sequence: number };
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
    turn.answer.phase = 'cancelled';
    render(turn, true);
  }

  async function respond(turn: Turn, turns: Turn[]) {
    stop(turn);
    const controller = new AbortController();
    active.set(turn, controller);
    const id = 'chat-' + crypto.randomUUID();
    const runtime = new AnswerRuntime(id, catalog, chatAnswerVersion);
    turn.visual = runtime;
    turn.answer = { phase: 'thinking', text: '', live: { receipts: 0 } };
    const answer = turn.answer;
    const current = () => active.get(turn) === controller && turn.answer === answer;
    let failure = '连接中断，未收到最终结果。';
    try {
      const response = await fetch('/__aui/answer', {
        method: 'POST',
        signal: controller.signal,
        headers: { 'content-type': 'application/json', 'x-aui-chat': '2' },
        body: JSON.stringify({ id, params: question(turn, turns) })
      });
      if (!response.ok) {
        if (response.status === 429) failure = '当前提问较多，请稍后重试。';
        else if (response.status === 400 || response.status === 403)
          failure = '问题未被接收，请检查内容和页面地址。';
        throw new Error('Submission failed');
      }
      for await (const outcome of outcomes(response)) {
        if (!current()) return;
        if (
          outcome.sequence !== answer.live!.receipts ||
          outcome.sequence >= 32 ||
          (outcome.status === 'accepted' && outcome.sequence !== 0) ||
          !receiveAnswer(runtime, outcome)
        )
          throw new Error('Invalid outcome');
        answer.live!.receipts++;
        if (outcome.status === 'accepted') continue;
        const snapshot = runtime.snapshot;
        answer.text = snapshot.text;
        switch (snapshot.status) {
          case 'complete':
            answer.phase = 'completed';
            break;
          case 'streaming':
            answer.phase = 'streaming';
            break;
          case 'stopped':
            answer.phase = 'cancelled';
            break;
          case 'error':
            failure =
              outcome.status === 'rejected'
                ? 'Agent 拒绝了这次请求。'
                : '模型生成中断，请检查本机登录或重试。';
            throw new Error('Provider failed');
        }
        const done = snapshot.status !== 'streaming';
        render(turn, done);
        if (done) return;
      }
      throw new Error('Missing terminal');
    } catch {
      if (!current()) return;
      runtime.interrupt('error');
      answer.phase = 'failed';
      answer.live!.failure = failure;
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
