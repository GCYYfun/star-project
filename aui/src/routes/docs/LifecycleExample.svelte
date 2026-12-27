<script lang="ts">
  import { createTask, applyTaskEvent, TaskPlan, type TaskChange } from '#lib';
  let { paused }: { paused?: boolean } = $props();
  const initial = createTask({
    id: 'meeting',
    conversationId: 'demo',
    agentId: 'assistant',
    title: '发送评审邀请',
    createdAt: 0,
    steps: [{ id: 'deliver', title: '确认并核对邀请' }]
  });
  // Replay ordered, already validated host events. No actual delivery takes place.
  const events: (TaskChange & { label: string })[] = [
    { type: 'start', label: '开始准备邀请' },
    {
      type: 'ask',
      label: '询问时间',
      choice: {
        id: 'time',
        title: '哪天合适？',
        options: [
          { id: 'tue', label: '周二' },
          { id: 'wed', label: '周三' }
        ]
      }
    },
    { type: 'choose', label: '选择周三', requestId: 'time', optionId: 'wed' },
    {
      type: 'review',
      label: '预览周三的邀请',
      action: { id: 'invite-1', title: '设计评审', fields: [{ label: '时间', value: '周三 10:00' }] }
    },
    { type: 'submit', label: '获得本次授权并提交', actionId: 'invite-1' },
    {
      type: 'receipt',
      label: '未收到确认',
      receipt: { actionId: 'invite-1', status: 'unknown', detail: '等待核对' }
    },
    {
      type: 'receipt',
      label: '核对原单成功',
      receipt: { actionId: 'invite-1', status: 'success', detail: '已送达' }
    }
  ];
  let index = $state(0);
  const task = $derived(
    events.slice(0, index).reduce(
      (previous, event, i) =>
        applyTaskEvent(previous, {
          ...event,
          taskId: initial.id,
          revision: i + 1,
          at: (i + 1) * 1000
        }),
      initial
    )
  );
</script>

<TaskPlan {task} {paused} />
<ol data-timeline aria-label="本轮事件">
  {#each task.events as event (event.revision)}
    <li data-event={event.type}>{event.label}</li>
  {/each}
</ol>
<div class="controls">
  <button type="button" disabled={!index} onclick={() => index--}>上一步</button>
  <output>v{task.revision} · {task.status}</output>
  <button type="button" onclick={() => (index = index === events.length ? 0 : index + 1)}>
    {index === events.length ? '重新播放' : '下一事件'}
  </button>
</div>

<style>
  ol {
    font-size: 13px;
    line-height: 1.9;
    margin: 8px 0;
    padding-left: 22px;
  }
  .controls {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
    margin-top: 16px;
  }
  output {
    font: 13px monospace;
    overflow-wrap: anywhere;
  }
  button {
    font: inherit;
    font-size: 13px;
    padding: 8px 14px;
    border: 1px solid #8887;
    color: inherit;
    background: none;
    border-radius: 22px;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.45;
    cursor: default;
  }
</style>
