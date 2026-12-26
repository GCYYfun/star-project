<script lang="ts">
  import { AgentActivity } from '#lib';
  let { paused }: { paused?: boolean } = $props();
  type Step = 'thinking' | 'searching' | 'streaming' | 'completed';
  let phase = $state<Step>('searching');
  const labels = {
    thinking: '正在分析问题',
    searching: '正在检索资料',
    streaming: '正在撰写摘要',
    completed: '摘要已完成'
  };
  const next: Record<Step, Step> = {
    thinking: 'searching',
    searching: 'streaming',
    streaming: 'completed',
    completed: 'thinking'
  };
</script>

<AgentActivity
  {phase}
  {paused}
  label={labels[phase]}
  progress={phase === 'searching' ? 0.62 : undefined}
>
  {#snippet actions(current)}
    <button type="button" onclick={() => (phase = next[phase])}>
      {current === 'completed' ? '再来一次' : '下一步'}
    </button>
  {/snippet}
</AgentActivity>

<style>
  button {
    font: inherit;
    font-size: 13px;
    color: inherit;
    background: transparent;
    border: 1px solid #8886;
    border-radius: 20px;
    padding: 8px 15px;
    cursor: pointer;
  }
</style>
