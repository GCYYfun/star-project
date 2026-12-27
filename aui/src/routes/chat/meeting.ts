import {
  applyTaskEvent,
  createTask,
  type AgentTask,
  type TaskChange,
  type TaskReceipt,
  type TaskSpec
} from '#lib';

export type TaskIntent =
  | { type: 'pause' | 'resume' | 'stop' }
  | { type: 'choose'; requestId: string; optionId: string }
  | { type: 'edit' | 'deny' | 'check' | 'approve'; actionId: string };

const slots = [
  { id: 'tue', label: '下周二', detail: '14:00 – 15:00' },
  { id: 'wed', label: '下周三', detail: '10:00 – 11:00' },
  { id: 'thu', label: '下周四', detail: '16:00 – 17:00' }
];
const agenda = '回顾原型反馈，选定首页方案，确认分工与交付日期。';

// This host owns the clock and an in-memory delivery record. The UI never sends an invitation.
export function startMeeting(
  spec: Pick<TaskSpec, 'id' | 'agentId' | 'conversationId'>,
  render: (task: AgentTask, checking: boolean) => void,
  finish: (summary: string) => void,
  delayedDelivery = false
) {
  let task = createTask({
    ...spec,
    createdAt: Date.now(),
    title: '设计评审安排',
    steps: [
      { id: 'find', title: '查询联系人和双方日程' },
      { id: 'draft', title: '整理评审资料与议程' },
      { id: 'send', title: '确认时间并发送邀请' }
    ]
  });
  let timer: number | undefined;
  let remaining = 0;
  let deadline = 0;
  let continuation: (() => void) | undefined;
  let disposed = false;
  let checking = false;
  let delivered: TaskReceipt | undefined;
  let selected = '';

  function send(change: TaskChange, label: string) {
    if (disposed) return false;
    const updated = applyTaskEvent(task, {
      ...change,
      label,
      at: Math.max(task.updatedAt, Date.now()),
      taskId: task.id,
      revision: task.revision + 1
    });
    if (updated === task) return false;
    task = updated;
    render(task, checking);
    return true;
  }
  function later(ms: number, run: () => void) {
    continuation = run;
    deadline = performance.now() + ms;
    const handle = window.setTimeout(() => {
      if (disposed || timer !== handle) return;
      timer = undefined;
      continuation = undefined;
      run();
    }, ms);
    timer = handle;
  }
  function dispose() {
    disposed = true;
    clearTimeout(timer);
    timer = undefined;
    continuation = undefined;
  }
  function requestTime() {
    send(
      {
        type: 'ask',
        choice: {
          id: task.id + '-time-' + task.revision,
          title: '你和 Alex 都有空，选哪个时段？',
          options: slots
        }
      },
      '请你选择一个共同空档'
    );
  }
  function lookup() {
    send({ type: 'start' }, '开始安排设计评审');
    send(
      { type: 'tool_start', tool: { id: 'people', name: '查找联系人', input: 'Alex' } },
      '查询示例通讯录'
    );
    send(
      {
        type: 'tool_start',
        tool: { id: 'times', name: '比对双方日历', input: '下周 · 60 分钟 · 北京时间' }
      },
      '同时检查示例日历'
    );
    later(850, () => {
      send(
        { type: 'tool_result', toolId: 'people', output: 'Alex Chen · alex@example.com' },
        '已找到 Alex Chen'
      );
      later(850, () => {
        send(
          {
            type: 'tool_result',
            toolId: 'times',
            output: slots.map((s) => s.label + ' ' + s.detail).join('\n')
          },
          '找到 3 个共同空档'
        );
        send({ type: 'advance' }, '开始整理会议资料');
        send(
          {
            type: 'tool_start',
            tool: { id: 'notes', name: '提取评审要点', input: '原型反馈 · 设计周报' }
          },
          '读取本地示例资料'
        );
        later(1250, () => {
          send({ type: 'tool_result', toolId: 'notes', output: agenda }, '已生成会议议程');
          send({ type: 'advance' }, '进入邀请确认');
          requestTime();
        });
      });
    });
  }
  function settle(receipt: TaskReceipt) {
    if (send({ type: 'receipt', receipt }, receipt.detail) && receipt.status === 'success') {
      finish(
        '你和 Alex 的设计评审定在' +
          selected +
          '（北京时间）。\n\n议程包括回顾原型反馈、选定首页方案和确认交付分工。'
      );
      dispose();
    }
  }
  function act(expected: AgentTask, intent: TaskIntent) {
    if (disposed || task.id !== expected.id || task.revision !== expected.revision) return;
    switch (intent.type) {
      case 'pause':
        if (send({ type: 'pause' }, '已暂停任务')) {
          clearTimeout(timer);
          timer = undefined;
          remaining = Math.max(0, deadline - performance.now());
        }
        break;
      case 'resume':
        if (send({ type: 'resume' }, '已继续任务') && continuation) later(remaining, continuation);
        break;
      case 'stop':
        if (send({ type: 'cancel' }, '已停止，未发送邀请')) dispose();
        break;
      case 'choose': {
        const slot = slots.find((option) => option.id === intent.optionId);
        if (!slot || !send(intent, '已选择' + slot.label + ' ' + slot.detail)) return;
        selected = slot.label + ' ' + slot.detail;
        send(
          {
            type: 'review',
            action: {
              id: task.id + '-invite-' + task.revision,
              title: '发送设计评审邀请？',
              fields: [
                { label: '收件人', value: 'Alex Chen · alex@example.com' },
                { label: '时间', value: selected + '（北京时间）' },
                { label: '地点', value: '线上会议' },
                { label: '议程', value: agenda }
              ],
              description: '仅在示例日历中创建这次邀请，不会发送邮件。'
            }
          },
          '等待你确认邀请内容'
        );
        break;
      }
      case 'edit':
        if (task.status === 'waiting_approval' && task.action.id === intent.actionId) requestTime();
        break;
      case 'deny':
        if (send({ type: 'deny', actionId: intent.actionId }, '你拒绝了这次邀请，未发送')) dispose();
        break;
      case 'approve': {
        if (task.status !== 'waiting_approval' || task.action.id !== intent.actionId || delivered)
          return;
        const actionId = task.action.id;
        if (!send({ type: 'submit', actionId }, '已确认并提交模拟邀请')) return;
        // Commit once, independently of whether the response gets back to the client.
        delivered = {
          actionId,
          status: 'success',
          detail: '已在示例日历中创建邀请。',
          reference: 'ACK-' + actionId
        };
        later(1150, () => {
          if (delayedDelivery)
            settle({
              actionId,
              status: 'unknown',
              detail: '未收到发送回执。请核对原邀请，避免重复发送。'
            });
          else if (delivered) settle(delivered);
        });
        break;
      }
      case 'check': {
        const record = delivered;
        if (checking || task.status !== 'unknown' || !record || record.actionId !== intent.actionId)
          return;
        checking = true;
        render(task, true);
        later(900, () => {
          checking = false;
          settle({ ...record, detail: '核对完成，原邀请已发送（模拟），未重复提交。' });
        });
        break;
      }
    }
  }
  render(task, false);
  later(420, lookup);
  return { act, dispose };
}
