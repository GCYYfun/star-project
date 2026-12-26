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

<details {...attrs} bind:open class={['call', className, { still: stopped(paused) }]} data-tool={status}>
  <summary>
    <svg
      width="18"
      height="18"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M8.5 4.5 14 10l-5.5 5.5M3 4.5 8.5 10 3 15.5M13 15.5h4" />
    </svg>
    <span class="name">{name}</span>
    <span class="result" role="status">
      {#if status === 'running'}
        <ThinkingOrb state="working" size={20} {paused} aria-hidden="true" />
      {:else}
        <svg
          width="15"
          height="15"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          {#if status === 'success'}<path d="m2.5 8.2 3.6 3.5 7.4-7.4" />
          {:else if status === 'pending'}<circle cx="8" cy="8" r="6" /><path d="M8 4.5V8l2 1.1" />
          {:else if status === 'error'}<circle cx="8" cy="8" r="6" /><path d="M8 5v3m0 2.4v.1" />
          {:else}<path d="m4 4 8 8m-8 0 8-8" />{/if}
        </svg>
      {/if}
      {statusLabel ?? captions[status]}
    </span>
    <svg
      class="arrow"
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      stroke-width="1.45"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="m4 6 4 4 4-4" />
    </svg>
  </summary>
  <div class="body">
    {#if input}<div>
        <span>参数</span>
        <pre>{input}</pre>
      </div>{/if}
    {#if status === 'success' && (output || children)}
      <div>
        <span>结果</span>{#if output}<pre>{output}</pre>{/if}{@render children?.()}
      </div>
    {:else if status === 'error'}
      <div class="issue">
        <span>错误</span>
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
    --line-color: color-mix(in srgb, currentColor 13%, transparent);
    --sub: color-mix(in srgb, currentColor 74%, transparent);
    border: 1px solid var(--line-color);
    border-radius: 14px;
    background: color-mix(in srgb, currentColor 2.5%, transparent);
    font: inherit;
    font-size: 14px;
    line-height: 1.5;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  summary {
    display: flex;
    align-items: center;
    cursor: pointer;
    list-style: none;
    padding: 12px 14px;
    gap: 10px;
    border-radius: inherit;
  }
  summary::-webkit-details-marker {
    display: none;
  }
  summary:hover,
  button:hover {
    background: color-mix(in srgb, currentColor 5%, transparent);
  }
  summary:focus-visible,
  button:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 3px;
  }
  .name {
    flex: 1;
    font-weight: 540;
    min-width: 0;
  }
  svg {
    flex: none;
  }
  summary > svg {
    color: var(--sub);
  }
  .arrow {
    transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .still .arrow {
    transition: none;
  }
  [open] .arrow {
    transform: rotate(180deg);
  }
  .result {
    display: flex;
    align-items: center;
    gap: 4px;
    color: var(--sub);
    font-size: 12px;
  }
  [data-tool='success'] .result {
    color: light-dark(#18734d, #89d9b2);
  }
  [data-tool='error'] .result,
  .issue {
    color: light-dark(#ad352c, #ffa99a);
  }
  .body {
    display: grid;
    gap: 12px;
    border-top: 1px solid var(--line-color);
    padding: 14px;
  }
  .body > div {
    min-width: 0;
  }
  .body span {
    font-size: 12px;
    color: var(--sub);
  }
  pre {
    font:
      13px/1.7 ui-monospace,
      Menlo,
      Consolas,
      monospace;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
    margin: 3px 0 0;
  }
  button {
    margin-top: 10px;
    border-radius: 9px;
    border: 1px solid currentColor;
    background: none;
    color: inherit;
    font: inherit;
    padding: 6px 14px;
    cursor: pointer;
  }
</style>
