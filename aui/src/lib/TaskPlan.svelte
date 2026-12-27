<script module lang="ts">
  import type { AgentTask, TaskStatus, TaskTool } from './task.js';
  export type TaskPlanProps = {
    task: Pick<AgentTask, 'title' | 'status' | 'steps' | 'stepIndex'> & { tools?: readonly TaskTool[] };
    open?: boolean;
    paused?: boolean;
    onPause?: () => void;
    onResume?: () => void;
  };
  const labels: Record<TaskStatus, string> = {
    queued: '准备中',
    running: '执行中',
    paused: '已暂停',
    waiting_input: '等待选择',
    waiting_approval: '等待确认',
    submitted: '已提交',
    unknown: '待核对',
    completed: '已完成',
    cancelled: '已停止',
    failed: '未完成'
  };
</script>

<script lang="ts">
  import './internal/interaction.css';
  import Check from '@lucide/svelte/icons/check';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import ListChecks from '@lucide/svelte/icons/list-checks';
  import Pause from '@lucide/svelte/icons/pause';
  import Play from '@lucide/svelte/icons/play';
  import CircleAlert from '@lucide/svelte/icons/circle-alert';
  import { stopped } from './internal/motion.svelte.js';
  import ThinkingOrb from './ThinkingOrb.svelte';
  import ToolCall from './ToolCall.svelte';
  let { task, open = $bindable(false), paused, onPause, onResume }: TaskPlanProps = $props();
  const id = $props.id();
  const running = $derived(task.status === 'running');
  const suspended = $derived(task.status === 'paused');
  const halted = $derived(task.status === 'failed' || task.status === 'cancelled');
  const done = $derived(task.status === 'completed' ? task.steps.length : task.stepIndex);
  const label = $derived(running && !open ? (task.steps[done]?.title ?? task.title) : task.title);
  const control = $derived(running ? onPause : suspended ? onResume : undefined);
</script>

<section
  data-plan={task.status}
  class={['aui-interaction', { still: stopped(paused) }]}
  aria-label="任务计划"
>
  <div class="summary">
    <button
      type="button"
      class="toggle"
      aria-expanded={open}
      aria-controls={id}
      onclick={() => (open = !open)}
    >
      {#if running}<ThinkingOrb state="working" size={20} {paused} aria-hidden="true" />
      {:else if suspended}<Pause size={16} />
      {:else if task.status === 'failed'}<CircleAlert size={16} />
      {:else}<ListChecks size={18} />{/if}
      <span class="title" role="status" aria-atomic="true">
        <span class="name">{label}</span>
        {#if suspended || halted}<span>{labels[task.status]}</span>{/if}
      </span>
      <span
        class="count"
        role="progressbar"
        aria-label="已完成步骤"
        aria-valuenow={done}
        aria-valuemin={0}
        aria-valuemax={task.steps.length}
        aria-valuetext={labels[task.status] + '，已完成 ' + done + ' / ' + task.steps.length}
      >
        {done}/{task.steps.length}
      </span>
      <ChevronRight class="caret" size={15} />
    </button>
    {#if control}
      <button
        type="button"
        class="play"
        aria-label={suspended ? '继续任务' : '暂停任务'}
        title={suspended ? '继续任务' : '暂停任务'}
        onclick={control}
      >
        {#if suspended}<Play size={14} fill="currentColor" />{:else}<Pause
            size={14}
            fill="currentColor"
          />{/if}
      </button>
    {/if}
  </div>
  <div {id} hidden={!open} class="details">
    <ol aria-label={task.title}>
      {#each task.steps as step, i (step.id)}
        <li
          class={{ finished: i < done, current: i === done && !halted, halted: i === done && halted }}
          aria-current={i === done && !halted ? 'step' : undefined}
        >
          <i aria-hidden="true">
            {#if i < done}<Check size={13} strokeWidth={2.5} />
            {:else if i === done && halted}<CircleAlert size={14} />
            {:else}<span></span>{/if}
          </i>
          <span>{step.title}</span>
        </li>
      {/each}
    </ol>
    {#if task.tools?.length}
      <div class="calls" role="group" aria-label="工具调用" data-tool-group>
        {#each task.tools as tool (tool.id)}
          <ToolCall
            name={tool.name}
            status={tool.status}
            input={tool.input}
            output={tool.status === 'success' ? tool.output : undefined}
            error={tool.status === 'error' ? tool.error : undefined}
            paused={paused || suspended || !open}
            statusLabel={tool.status === 'running' && suspended ? '已暂停' : undefined}
          />
        {/each}
      </div>
    {/if}
  </div>
</section>

<style>
  section {
    --muted-ink: color-mix(in srgb, currentColor 68%, transparent);
    --edge: color-mix(in srgb, currentColor 13%, transparent);
    font: inherit;
    font-size: 14px;
    line-height: 1.5;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .summary,
  .title,
  button,
  li,
  i {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .summary {
    gap: 10px;
  }
  button {
    min-height: 34px;
    min-width: 0;
    padding: 0;
    background: none;
    border: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
    border-radius: 8px;
  }
  .toggle {
    color: var(--muted-ink);
    font-size: 13px;
  }
  .toggle:hover,
  .toggle[aria-expanded='true'],
  [data-plan='running'] .toggle {
    color: inherit;
  }
  .title {
    min-width: 0;
    flex-wrap: wrap;
    gap: 2px 8px;
  }
  .name {
    font-weight: 520;
  }
  button :global(svg),
  button :global(canvas) {
    flex: none;
  }
  .count {
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    color: var(--muted-ink);
  }
  .toggle :global(.caret) {
    opacity: 0.8;
  }
  .toggle[aria-expanded='true'] :global(.caret) {
    transform: rotate(90deg);
  }
  .play {
    width: 32px;
    flex: none;
    justify-content: center;
    color: var(--muted-ink);
    border-radius: 50%;
  }
  .play:hover {
    background: color-mix(in srgb, currentColor 9%, transparent);
    color: inherit;
  }
  button:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 3px;
  }
  .details {
    padding: 4px 0 6px 3px;
  }
  ol {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li {
    gap: 12px;
    min-height: 32px;
    color: var(--muted-ink);
    position: relative;
    padding: 4px 0;
  }
  li:not(:last-child)::after {
    content: '';
    position: absolute;
    width: 1px;
    left: 7.5px;
    top: calc(50% + 10px);
    height: calc(100% - 20px);
    background: var(--edge);
  }
  li.current {
    color: inherit;
    font-weight: 520;
  }
  i {
    justify-content: center;
    width: 16px;
    height: 16px;
    flex: none;
  }
  i span {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    border: 1px solid currentColor;
    opacity: 0.6;
  }
  .finished i,
  .current i {
    color: var(--aui-active);
  }
  .current i span {
    background: currentColor;
    opacity: 1;
    box-shadow: 0 0 0 4px color-mix(in srgb, currentColor 13%, transparent);
  }
  .calls {
    margin-top: 10px;
    padding-top: 8px;
    border-top: 1px solid var(--edge);
  }
  .calls :global([data-tool]) {
    font-size: 13px;
  }
  section:not(.still) .toggle :global(.caret) {
    transition: transform 180ms cubic-bezier(0.2, 0.75, 0.2, 1);
  }
  section:not(.still) .details:not([hidden]) {
    animation: reveal 180ms cubic-bezier(0.2, 0.75, 0.2, 1);
  }
  @keyframes reveal {
    from {
      opacity: 0.25;
      transform: translateY(-3px);
    }
  }
  @media (pointer: coarse) {
    button {
      min-height: 44px;
    }
    .play {
      width: 44px;
    }
  }
</style>
