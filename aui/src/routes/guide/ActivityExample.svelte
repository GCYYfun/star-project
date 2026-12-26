<script lang="ts">
  import { AgentActivity, type AgentPhase } from '#lib';

  let { paused }: { paused?: boolean } = $props();
  let phase = $state<AgentPhase>('searching');
  const states = {
    thinking: ['正在理解问题', '准备整理 AUI 的接入方式。'],
    searching: ['正在检索文档', '已找到使用指南，继续查找组件说明和示例。'],
    waiting: ['等你确认', '将读取 3 份示例文档，用于生成接入说明。'],
    executing: ['正在读取文档', '正在读取最后一份组件示例。'],
    streaming: ['正在撰写摘要', '在 Svelte 应用中导入组件，用响应式属性传入当前阶段。'],
    completed: [
      '摘要已完成',
      '在 Svelte 应用中导入组件，用响应式属性传入当前阶段。把停止和重试操作交给宿主处理。'
    ],
    failed: ['文档读取失败', '其中一份资料暂时不可用。重试可重新检索文档。'],
    cancelled: ['已停止', '这次任务已结束，可以重新检索。']
  } satisfies Record<AgentPhase, [string, string]>;

  const next: Partial<Record<AgentPhase, AgentPhase>> = {
    thinking: 'searching',
    searching: 'waiting',
    executing: 'streaming',
    streaming: 'completed'
  };
  const progress = $derived(phase === 'searching' ? 1 / 3 : phase === 'executing' ? 2 / 3 : undefined);
</script>

<section aria-label="任务状态示例">
  <div class="preview">
    <AgentActivity {phase} {paused} {progress} label={states[phase][0]}>
      {#snippet actions(current)}
        {#if current === 'waiting'}
          <button type="button" onclick={() => (phase = 'cancelled')}>拒绝</button>
          <button type="button" class="primary" onclick={() => (phase = 'executing')}>同意读取</button>
        {:else if current === 'failed' || current === 'cancelled'}
          <button type="button" onclick={() => (phase = 'searching')}>重试</button>
        {:else if current === 'completed'}
          <button type="button" onclick={() => (phase = 'thinking')}>重新开始</button>
        {:else}
          <button type="button" onclick={() => (phase = 'cancelled')}>停止</button>
        {/if}
      {/snippet}
      <p>{states[phase][1]}</p>
    </AgentActivity>
  </div>
  <div class="controls">
    <label>
      模拟阶段
      <select bind:value={phase}>
        {#each Object.entries(states) as [value, [label]]}
          <option {value}>{label}</option>
        {/each}
      </select>
    </label>
    {#if next[phase]}
      <button type="button" onclick={() => (phase = next[phase] ?? phase)}>下一步</button>
    {/if}
  </div>
</section>

<style>
  section {
    border: 1px solid var(--line, #7776);
    border-radius: 16px;
    overflow: hidden;
    font-size: 14px;
  }
  .preview {
    background: var(--card, transparent);
    padding: clamp(16px, 4vw, 28px);
  }
  p {
    color: var(--muted, inherit);
    line-height: 1.7;
    margin: 0;
  }
  .controls,
  label {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    font-size: 13px;
  }
  .controls {
    border-top: 1px solid var(--line, #7776);
    padding: 12px 16px;
    justify-content: space-between;
  }
  label {
    color: var(--muted, inherit);
  }
  button,
  select {
    font: inherit;
    font-weight: 500;
    color: var(--text, inherit);
    background: var(--control, #8882);
    border: 1px solid var(--line, #7776);
    border-radius: 18px;
    min-height: 36px;
    padding-inline: 14px;
    cursor: pointer;
  }
  select {
    padding-inline-end: 4px;
  }
  option {
    color: CanvasText;
    background: Canvas;
  }
  button:hover,
  select:hover {
    background: var(--hover, #8883);
  }
  .primary {
    color: var(--bg, Canvas);
    background: var(--text, CanvasText);
  }
  .primary:hover {
    background: var(--label, CanvasText);
  }
  @media (max-width: 440px) {
    .controls {
      padding: 12px;
    }
    button,
    select {
      min-height: 40px;
      padding-inline: 10px;
    }
    select {
      padding-inline-end: 2px;
    }
  }
</style>
