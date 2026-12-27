<script lang="ts">
  import { TaskPlan, type TaskPlanProps } from '#lib';
  let { paused, initial = 'steps' }: { paused?: boolean; initial?: 'steps' | 'tools' | 'compact' } =
    $props();
  let suspended = $state(false);
  const task = $derived<TaskPlanProps['task']>({
    title: '安排设计评审',
    status: suspended ? 'paused' : 'running',
    stepIndex: 1,
    steps: [
      { id: 'people', title: '确认参会人' },
      { id: 'calendar', title: '查找共同空档' },
      { id: 'invite', title: '确认并发送邀请' }
    ],
    tools:
      initial === 'tools'
        ? [
            { id: 'people', name: '查找联系人', input: 'Alex', status: 'success', output: 'Alex Chen' },
            { id: 'calendar', name: '查询空闲时间', input: '下周 · 你和 Alex Chen', status: 'running' }
          ]
        : undefined
  });
</script>

<TaskPlan
  {task}
  {paused}
  open={initial !== 'compact'}
  onPause={() => (suspended = true)}
  onResume={() => (suspended = false)}
/>
