import type { PermissionDecision } from '#lib';
import { answerDemo, answerPrompts } from './answerDemo.js';
import { searchComponents } from '../docs/registry.js';
import {
  exampleReply,
  isPending,
  type Answer,
  type Call,
  type Reply,
  type Turn
} from './conversation.js';

export const prompts = {
  ...answerPrompts,
  tools: '搜索语音组件，帮我挑一个适合聊天输入框的效果。',
  permission: '查看示例日历，帮我找出周五下午能开一小时会的时段。',
  stream: '写一篇短笺，讲讲海边小镇的一天。'
} as const;

function plan(turn: Turn): Call | undefined {
  if (turn.attachment) return;
  if (/日程|日历|安排会议|空闲时间/.test(turn.text))
    return {
      kind: 'calendar',
      name: '读取示例日历',
      input: '示例日历 · 周五 13:00–18:00 · 仅读取空忙时段',
      status: 'pending'
    };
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
    return { kind: 'search', name: '搜索组件库', input: query ?? type, status: 'running' };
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
          '。展开工具详情可以查看对应文档。'
  };
}

const letter =
  '清晨，第一艘渔船进港的时候，面包店也刚打开门。街上有两种气味，一种是潮湿的海盐，一种是刚烤好的黄油。\n\n午后，镇上的人把椅子搬到屋檐下。孩子们在码头边数水母，卖花的人用旧报纸包好最后一束雏菊。\n\n到了傍晚，海面把落日拆成细碎的金色。远处灯塔亮起来，我才想起给你写信。\n\n下次你来，我们就从那家面包店开始走。';

export function createRunner(render: (turn: Turn, final?: boolean) => void) {
  const timers = new Map<Turn, number>();
  let attempt = 0;
  function clear(turn: Turn) {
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
  function stream(turn: Turn, reply: Reply, long = false) {
    const answer = turn.answer;
    // The fixture supplies complete grapheme clusters. StreamingMessage itself
    // renders exactly the prefix passed by a real host, without another timer.
    const parts = Array.from(
      new Intl.Segmenter('zh', { granularity: 'grapheme' }).segment(reply.text),
      (unit) => unit.segment
    );
    const batch = long ? 3 : Math.max(1, Math.ceil(parts.length / 12));
    let offset = 0;
    function receive() {
      answer.text += parts.slice(offset, offset + batch).join('');
      offset += batch;
      if (offset >= parts.length) {
        Object.assign(answer, reply, { phase: 'completed' });
        render(turn, true);
      } else {
        answer.phase = 'streaming';
        render(turn);
        after(turn, long ? 96 : 80, receive);
      }
    }
    receive();
  }
  function execute(turn: Turn, call: Call) {
    const answer = turn.answer;
    call.status = 'running';
    answer.phase = call.kind === 'calendar' ? 'executing' : 'searching';
    render(turn);
    after(turn, 1000, () => {
      try {
        const result = call.kind === 'calendar' ? readCalendar() : search(call.input);
        call.output = result.output;
        if ('matches' in result) call.matches = result.matches;
        call.status = 'success';
        stream(turn, { text: result.text }, true);
      } catch {
        call.status = 'error';
        call.error = '示例数据暂时无法读取，请重试。';
        answer.phase = 'failed';
        render(turn, true);
      }
    });
  }
  function decide(turn: Turn, request: Answer, decision: PermissionDecision) {
    if (request !== turn.answer || request.phase !== 'waiting' || request.call?.status !== 'pending')
      return;
    if (decision === 'allow') execute(turn, request.call);
    else {
      request.call.status = 'denied';
      request.text = '你已拒绝这次请求，没有读取日程。';
      request.phase = 'cancelled';
      render(turn, true);
    }
  }
  function respond(turn: Turn) {
    clear(turn);
    turn.visual?.interrupt();
    turn.visual = undefined;
    if (turn.answer.phase === 'completed') turn.alternate = !turn.alternate;
    turn.answer = { phase: 'thinking', text: '' };
    const answer = turn.answer;
    after(turn, 460, () => {
      const call = plan(turn);
      if (call) {
        answer.call = call;
        if (call.kind === 'calendar') {
          answer.phase = 'waiting';
          render(turn);
        } else execute(turn, answer.call);
      } else if (
        !turn.attachment &&
        (turn.text === prompts.stream || /流式(消息|回复|输出)/.test(turn.text))
      ) {
        stream(turn, { text: letter }, true);
      } else {
        const demo = !turn.attachment && answerDemo(turn.text, 'preview-' + ++attempt);
        if (!demo) return stream(turn, exampleReply(turn));
        turn.visual = demo.runtime;
        const receive = () => {
          const snapshot = demo.advance();
          const complete = snapshot.status === 'complete';
          answer.text = snapshot.text;
          answer.phase = complete ? 'completed' : 'streaming';
          render(turn, complete);
          if (!complete) after(turn, 88, receive);
        };
        receive();
      }
    });
  }
  function stop(turn: Turn) {
    if (!isPending(turn.answer)) return;
    clear(turn);
    turn.visual?.interrupt();
    const call = turn.answer.call;
    if (call && (call.status === 'running' || call.status === 'pending')) call.status = 'cancelled';
    turn.answer.phase = 'cancelled';
    render(turn, true);
  }
  function destroy() {
    timers.forEach((timer) => clearTimeout(timer));
    timers.clear();
  }
  return { respond, decide, stop, destroy };
}
