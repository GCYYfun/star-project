<script lang="ts">
  import { AgentActivity } from '#lib';
  const labels = {
    thinking: '正在梳理设计评审的要求',
    searching: '正在查找上次评审的会议记录',
    streaming: '正在撰写评审摘要',
    completed: '评审摘要已完成'
  };
  let { paused, initial = 'searching' }: { paused?: boolean; initial?: keyof typeof labels } = $props();
</script>

<AgentActivity phase={initial} {paused} label={labels[initial]} />
