<script module lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  const captions = {
    pending: '待确认',
    running: '运行中',
    success: '已完成',
    error: '调用失败',
    denied: '已拒绝',
    cancelled: '已取消'
  } as const;
  export type ToolCallStatus = keyof typeof captions;
  export type ToolCallProps = Omit<HTMLAttributes<HTMLDetailsElement>, 'children'> & {
    /** Human-readable action. The host supplies only data suitable for display. */
    name: string;
    status: ToolCallStatus;
    input?: string;
    output?: string;
    error?: string;
    open?: boolean;
    paused?: boolean;
    statusLabel?: string;
    retryLabel?: string;
    onRetry?: () => void;
    /** Optional rich result, visible only on success. */
    children?: Snippet;
  };
</script>

<script lang="ts">
  import './internal/interaction.css';
  import Check from '@lucide/svelte/icons/check';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import Clock from '@lucide/svelte/icons/clock';
  import Ban from '@lucide/svelte/icons/ban';
  import CircleAlert from '@lucide/svelte/icons/circle-alert';
  import ThinkingOrb from './ThinkingOrb.svelte';
  import { stopped } from './internal/motion.svelte.js';
  let {
    name,
    status,
    input,
    output,
    error,
    open = $bindable(false),
    paused,
    statusLabel,
    retryLabel = '重试',
    onRetry,
    children,
    class: className,
    ...attrs
  }: ToolCallProps = $props();
</script>

<details
  {...attrs}
  bind:open
  class={['aui-interaction', 'call', className, { still: stopped(paused) }]}
  data-tool={status}
>
  <summary>
    <span class="state" aria-hidden="true">
      {#if status === 'running'}<ThinkingOrb state="working" size={20} {paused} />
      {:else if status === 'success'}<Check size={16} />
      {:else if status === 'pending'}<Clock size={15} />
      {:else if status === 'error'}<CircleAlert size={15} />
      {:else}<Ban size={15} />{/if}
    </span>
    <span class="name">{name}</span>
    <span class="result" role="status">{statusLabel ?? captions[status]}</span>
    <ChevronRight size={14} class="arrow" />
  </summary>
  <div class="body">
    {#if input}<div>
        <span>输入</span>
        <pre>{input}</pre>
      </div>{/if}
    {#if status === 'success' && (output || children)}
      <div>
        <span>结果</span>{#if output}<pre>{output}</pre>{/if}{@render children?.()}
      </div>
    {:else if status === 'error'}
      <div class="issue">
        <pre>{error || '调用未完成'}</pre>
        {#if onRetry}<button type="button" onclick={onRetry}>{retryLabel}</button>{/if}
      </div>
    {:else if !input}
      <div>{statusLabel ?? captions[status]}</div>
    {/if}
  </div>
</details>

<style>
  .call {
    --edge: color-mix(in srgb, currentColor 15%, transparent);
    --sub: color-mix(in srgb, currentColor 70%, transparent);
    font: inherit;
    font-size: 14px;
    line-height: 1.55;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  summary {
    display: flex;
    width: fit-content;
    max-width: 100%;
    align-items: center;
    cursor: pointer;
    list-style: none;
    min-height: 34px;
    padding: 0;
    gap: 8px;
    border-radius: 7px;
    color: var(--sub);
    font-size: 13px;
  }
  summary::-webkit-details-marker {
    display: none;
  }
  summary:hover,
  [open] summary,
  [data-tool='running'] summary {
    color: inherit;
  }
  summary:focus-visible,
  button:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 3px;
  }
  .name {
    font-weight: 510;
    min-width: 0;
  }
  .state {
    display: grid;
    place-items: center;
    width: 18px;
    flex: none;
  }
  [data-tool='success'] .state {
    color: var(--aui-success);
  }
  .result {
    font-size: 12px;
    flex: none;
  }
  [data-tool='error'] .state,
  [data-tool='error'] .result,
  .issue {
    color: var(--aui-danger);
  }
  .call :global(.arrow) {
    flex: none;
    opacity: 0.8;
  }
  .call:not(.still) :global(.arrow) {
    transition: transform 180ms cubic-bezier(0.2, 0.75, 0.2, 1);
  }
  [open] :global(.arrow) {
    transform: rotate(90deg);
  }
  .body {
    margin: 4px 0 10px 9px;
    display: grid;
    gap: 9px;
    border-left: 1px solid var(--edge);
    padding: 3px 0 3px 16px;
  }
  .body > div {
    min-width: 0;
  }
  .body span {
    font-size: 12px;
    color: var(--sub);
  }
  pre {
    font: inherit;
    font-size: 13px;
    white-space: pre-wrap;
    margin: 2px 0 0;
    overflow-wrap: anywhere;
  }
  button {
    padding: 5px 14px;
    font: inherit;
    background: none;
    color: inherit;
    cursor: pointer;
    min-height: 34px;
    border: 1px solid var(--edge);
    border-radius: 22px;
    margin-top: 9px;
  }
  button:hover {
    background: color-mix(in srgb, currentColor 6%, transparent);
  }
  .call:not(.still)[open] .body {
    animation: reveal 180ms cubic-bezier(0.2, 0.75, 0.2, 1);
  }
  @keyframes reveal {
    from {
      opacity: 0.25;
      transform: translateY(-3px);
    }
  }
  @media (pointer: coarse) {
    summary,
    button {
      min-height: 44px;
    }
  }
</style>
