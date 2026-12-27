import { createTask, applyTaskEvent, type AgentTask, type TaskChange, type TaskSpec } from '#lib';
import type { TaskIntent } from './meeting.js';

export type ReviewFile = { name: string; content: string; patch: string };

// Both the displayed patch and the replacement are derived from the same local example.
export function startReview(
  spec: Pick<TaskSpec, 'id' | 'conversationId' | 'agentId'>,
  render: (task: AgentTask, file: ReviewFile) => void
) {
  const file = 'src/Assistant.svelte';
  const previous = '  <XingLingAvatar />';
  const proposed = '  <XingLingAvatar state={busy ? "working" : "default"} />';
  const start = [
    '<script>',
    "  import { XingLingAvatar } from 'aui';",
    '  let { busy } = $props();',
    '</script>',
    '',
    '<header>'
  ];
  const end = '</header>';
  const source = (avatar: string) => [...start, avatar, end].join('\n');
  const patch = ['@@ -6,3 +6,3 @@', ' <header>', '-' + previous, '+' + proposed, ' ' + end].join('\n');
  let snapshot: ReviewFile = { name: file, content: source(previous), patch };
  let task = createTask({
    ...spec,
    title: '更新助手头像',
    createdAt: Date.now(),
    steps: [{ id: 'edit', title: '审阅头像改动' }]
  });
  let disposed = false;
  function change(data: TaskChange, label: string) {
    if (disposed) return false;
    const next = applyTaskEvent(task, {
      ...data,
      taskId: task.id,
      revision: task.revision + 1,
      at: Math.max(task.updatedAt, Date.now()),
      label
    });
    if (next === task) return false;
    task = next;
    return true;
  }
  change({ type: 'start' }, '已读取示例文件');
  change(
    {
      type: 'review',
      action: {
        id: task.id + '-edit',
        title: '应用这处修改？',
        description: '回复时头像切换到工作状态，空闲时恢复。',
        fields: [{ label: '范围', value: '仅修改当前对话中的示例文件' }]
      }
    },
    '等待确认文件改动'
  );
  render(task, snapshot);

  function act(expected: AgentTask, intent: TaskIntent) {
    if (
      disposed ||
      task.id !== expected.id ||
      task.revision !== expected.revision ||
      task.status !== 'waiting_approval'
    )
      return;
    if (intent.type === 'stop') change({ type: 'cancel' }, '已停止编辑');
    else if (intent.type === 'deny') change({ type: 'deny', actionId: intent.actionId }, '保留原文件');
    else if (intent.type === 'approve') {
      const actionId = intent.actionId;
      if (!change({ type: 'submit', actionId }, '已确认改动')) return;
      snapshot = { ...snapshot, content: source(proposed) };
      change(
        { type: 'receipt', receipt: { actionId, status: 'success', detail: '已更新示例文件 ' + file } },
        '已更新示例'
      );
    } else return;
    render(task, snapshot);
  }
  return {
    act,
    dispose() {
      disposed = true;
    }
  };
}
