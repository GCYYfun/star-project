import type { AgentMessage, AgentTask, PermissionDecision, TaskTool } from '#lib';
import { searchComponents } from '../docs/registry.js';
import {
  personalAgentId,
  currentTask,
  newAnswer,
  exampleReply,
  preparationMs,
  isPending,
  type Reply,
  type Turn
} from './conversation.js';
import { playText } from '#lib';
import { startMeeting, type TaskIntent } from './meeting.js';
import { startReview } from './review.js';

import { scenes } from './scenes.js';
import { answerDemo } from './answerDemo.js';

type Lookup = { kind: 'search' | 'calendar'; name: string; input: string };
const calendar: Lookup = {
  kind: 'calendar',
  name: '读取示例日历',
  input: '示例日历 · 周五 13:00–18:00 · 仅读取空忙时段'
};
function plan(turn: Turn): Lookup | undefined {
  if (turn.files.length) return;
  if (/日程|日历|安排会议|空闲时间/.test(turn.text)) return calendar;
  if (/查找|查一下|检索|搜索|工具调用/.test(turn.text)) {
    const query = turn.text.trim().match(/^(?:搜索|检索|查找)组件[\s：:]+(.+)$/)?.[1];
    const type = /语音|声音|voice/i.test(turn.text)
      ? 'voice'
      : /粒子|思考/.test(turn.text)
        ? 'thinking'
        : /头像/.test(turn.text)
          ? 'avatar'
          : /图片|图像/.test(turn.text)
            ? 'image'
            : /液态/.test(turn.text)
              ? 'liquid'
              : '';
    return { kind: 'search', name: '搜索组件库', input: query ?? type };
  }
}

// These functions only read local examples. The calendar runs after an explicit
// decision for this answer. A fresh attempt always gets a new request.
function readCalendar(): { text: string; output: string; matches?: never } {
  const busy = [
    [13, 14],
    [15, 17]
  ];
  const clock = (h: number) => h + ':00';
  const gaps = Array.from({ length: 5 }, (_, i) => i + 13)
    .filter((start) => !busy.some(([from, to]) => start >= from && start < to))
    .map((h) => clock(h) + '–' + clock(h + 1));
  return {
    output: busy.map(([a, b]) => clock(a) + '–' + clock(b) + '  忙碌').join('\n'),
    text:
      '周五下午有两个一小时的空档，分别是 ' +
      gaps.join(' 和 ') +
      '。\n\n建议选第一个时段，这样傍晚还有时间处理当天的收尾工作。'
  };
}
function search(input: string) {
  const term = input.trim().toLowerCase();
  const matches = searchComponents(term).map(({ name, label, slug }) => ({ name, label, slug }));
  // Put documents used by the recommendation first, ahead of related matches.
  if (term === 'voice') {
    const order = new Map([
      ['VoiceBeam', 0],
      ['VoiceRing', 1],
      ['VoiceOrb', 2]
    ]);
    matches.sort((a, b) => (order.get(a.name) ?? 3) - (order.get(b.name) ?? 3));
  }
  if (!matches.length)
    return {
      matches,
      output: '没有匹配项',
      text: '没有找到匹配的组件。试试「搜索组件 Voice」或「搜索组件 Orb」。'
    };
  return {
    matches,
    output: '匹配到 ' + matches.length + ' 个组件',
    text:
      term === 'voice'
        ? '找到了 ' +
          matches.length +
          ' 个语音相关组件。聊天输入框更适合用 VoiceBeam，光带能贴着输入框底部跟随音量变化。\n\n如果要突出独立的语音通话状态，可以用 VoiceRing。'
        : '找到了 ' +
          matches.length +
          ' 个相关组件，包括 ' +
          matches
            .slice(0, 3)
            .map((x) => x.name + '（' + x.label + '）')
            .join('、') +
          '。'
  };
}

const letter =
  '清晨，第一艘渔船进港的时候，面包店也刚打开门。街上有两种气味，一种是潮湿的海盐，一种是刚烤好的黄油。\n\n午后，镇上的人把椅子搬到屋檐下。孩子们在码头边数水母，卖花的人用旧报纸包好最后一束雏菊。\n\n到了傍晚，海面把落日拆成细碎的金色。远处灯塔亮起来，我才想起给你写信。\n\n下次你来，我们就从那家面包店开始走。';

export function createRunner(
  render: (turn: Turn, final?: boolean) => void,
  speed: () => number = () => 1
) {
  const tasks = new Map<Turn, ReturnType<typeof startMeeting>>();
  const players = new Map<Turn, () => void>();
  const timers = new Map<Turn, number>();
  function clear(turn: Turn) {
    players.get(turn)?.();
    players.delete(turn);
    tasks.get(turn)?.dispose();
    tasks.delete(turn);
    clearTimeout(timers.get(turn));
    timers.delete(turn);
  }
  function after(turn: Turn, ms: number, fn: () => void) {
    const answer = turn.answer;
    const timer = window.setTimeout(() => {
      if (timers.get(turn) !== timer || turn.answer !== answer) return;
      timers.delete(turn);
      fn();
    }, ms);
    timers.set(turn, timer);
  }
  function stream(turn: Turn, reply: Reply) {
    const answer = turn.answer;
    if (answer.parts[0]?.type === 'activity') answer.parts = [];
    answer.parts.push({ type: 'text', text: '', status: 'streaming' });
    const output = answer.parts.at(-1);
    if (output?.type !== 'text') return;
    const cancel = playText(
      reply.text,
      (text, done) => {
        if (turn.answer !== answer || output.type !== 'text') return;
        output.text = text;
        if (done) {
          players.delete(turn);
          output.status = 'complete';
          if (reply.code) answer.parts.push({ type: 'code', code: reply.code });
          if (reply.image) answer.parts.push({ type: 'image', ...reply.image });
        }
        render(turn, done && !currentTask(answer));
      },
      { speed, rate: 32 }
    );
    players.set(turn, cancel);
  }
  function tool(turn: Turn, lookup: Lookup) {
    return { id: turn.answer.id, name: lookup.name, input: lookup.input || '全部组件' };
  }
  function execute(turn: Turn, lookup: Lookup) {
    const answer = turn.answer;
    const base = tool(turn, lookup);
    answer.parts = [{ type: 'tool', tool: { ...base, status: 'running' } }];
    render(turn);
    after(turn, 1000, () => {
      try {
        const result = lookup.kind === 'calendar' ? readCalendar() : search(lookup.input);
        answer.parts = [
          {
            type: 'tool',
            tool: { ...base, status: 'success', output: result.output },
            links: result.matches?.map((m) => ({
              href: '/docs/' + m.slug,
              label: m.name,
              description: m.label
            }))
          }
        ];
        stream(turn, { text: result.text });
      } catch {
        answer.parts = [
          { type: 'tool', tool: { ...base, status: 'error', error: '示例数据暂时无法读取，请重试。' } }
        ];
        render(turn, true);
      }
    });
  }
  function decide(turn: Turn, request: AgentMessage, decision: PermissionDecision) {
    if (request !== turn.answer || request.parts[0]?.type !== 'permission') return;
    if (decision === 'allow') execute(turn, calendar);
    else {
      request.parts = [
        { type: 'tool', tool: { ...tool(turn, calendar), status: 'denied' } },
        { type: 'text', text: '你已拒绝这次请求，没有读取日程。', status: 'complete' }
      ];
      render(turn, true);
    }
  }
  function meeting(turn: Turn) {
    const answer = turn.answer;
    const session = startMeeting(
      { id: answer.id, conversationId: answer.conversationId, agentId: personalAgentId },
      (task, checking) => {
        if (turn.answer !== answer) return;
        turn.checking = checking;
        answer.parts = [{ type: 'task', task }];
        if (task.status === 'cancelled' || task.status === 'failed') tasks.delete(turn);
        render(turn);
      },
      (summary) => {
        tasks.delete(turn);
        if (turn.answer === answer) stream(turn, { text: summary });
      },
      turn.delayedDelivery
    );
    tasks.set(turn, session);
  }
  function interact(turn: Turn, expected: AgentTask, intent: TaskIntent) {
    tasks.get(turn)?.act(expected, intent);
  }
  function respond(turn: Turn, retry = false) {
    if (retry) {
      const task = currentTask(turn.answer);
      if (isPending(turn.answer) || (task && task.status !== 'cancelled')) return;
      if (turn.answer.parts.some((p) => p.type === 'text' && p.status === 'complete'))
        turn.alternate = !turn.alternate;
      turn.answer = newAnswer(turn.answer.conversationId, turn.reasoning);
    }
    clear(turn);
    turn.visual?.interrupt();
    turn.visual = undefined;
    turn.file = undefined;
    if (
      !turn.files.length &&
      (turn.text === scenes.review.prompt || /审阅改动|查看差异|改动预览/.test(turn.text))
    ) {
      const answer = turn.answer;
      after(turn, preparationMs[turn.reasoning], () => {
        const session = startReview(
          { id: answer.id, conversationId: answer.conversationId, agentId: personalAgentId },
          (task, file) => {
            if (turn.answer !== answer) return;
            turn.file = file;
            answer.parts = [{ type: 'task', task }];
            if (task.status === 'completed' || task.status === 'cancelled' || task.status === 'failed')
              tasks.delete(turn);
            render(turn);
          }
        );
        tasks.set(turn, session);
      });
      return;
    }
    if (
      !turn.files.length &&
      (turn.text === scenes.meeting.prompt ||
        /安排.*(会议|评审|开会)|和\s*Alex.*(约|会议|开会)|个人助理任务/i.test(turn.text))
    ) {
      meeting(turn);
      return;
    }
    after(turn, preparationMs[turn.reasoning], () => {
      const lookup = plan(turn);
      if (lookup?.kind === 'calendar') {
        turn.answer.parts = [
          {
            type: 'permission',
            id: turn.answer.id,
            title: '允许查看周五的空闲时间吗？',
            scope: '只读取示例日历中 13:00 至 18:00 的忙闲状态，单次有效。不会访问设备日历。'
          }
        ];
        render(turn);
      } else if (lookup) execute(turn, lookup);
      else if (
        !turn.files.length &&
        (turn.text === scenes.stream.prompt || /流式(消息|回复|输出)/.test(turn.text))
      )
        stream(turn, { text: letter });
      else {
        const answer = turn.answer;
        const demo = !turn.files.length && answerDemo(turn.text, answer.id);
        if (!demo) return stream(turn, exampleReply(turn));
        turn.visual = demo.runtime;
        const receive = () => {
          const snapshot = demo.advance();
          const complete = snapshot.status === 'complete';
          answer.parts = [{ type: 'text', text: snapshot.text, status: snapshot.status }];
          render(turn, complete);
          if (!complete) after(turn, 88 / speed(), receive);
        };
        receive();
      }
    });
  }
  function stop(turn: Turn) {
    if (!isPending(turn.answer)) return;
    const task = currentTask(turn.answer);
    if (task && task.status !== 'completed') {
      interact(turn, task, { type: 'stop' });
      return;
    }
    clear(turn);
    turn.visual?.interrupt();
    const parts = turn.answer.parts;
    const first = parts[0];
    if (first.type === 'activity') parts.shift();
    if (first.type === 'permission' || (first.type === 'tool' && first.tool.status === 'running')) {
      const cancelled: TaskTool = {
        ...(first.type === 'tool' ? first.tool : tool(turn, calendar)),
        status: 'cancelled'
      };
      parts[0] = { type: 'tool', tool: cancelled };
    }
    const output = parts.find((p) => p.type === 'text');
    if (output) output.status = 'stopped';
    else parts.push({ type: 'text', text: '', status: 'stopped' });
    render(turn, !task);
  }
  function destroy() {
    players.forEach((cancel) => cancel());
    players.clear();
    tasks.forEach((m) => m.dispose());
    tasks.clear();
    timers.forEach((timer) => clearTimeout(timer));
    timers.clear();
  }
  return { respond, decide, interact, stop, destroy };
}
