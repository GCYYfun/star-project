<script module lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  export type PermissionDecision = 'allow' | 'deny';
  const labels = {
    pending: '等待确认',
    approved: '已允许本次操作',
    denied: '已拒绝',
    cancelled: '请求已取消'
  };
  export type PermissionStatus = keyof typeof labels;
  export type PermissionRequestProps = Omit<HTMLAttributes<HTMLElement>, 'children'> & {
    title: string;
    /** State the exact scope, duration and effect of the requested operation. */
    scope: string;
    status?: PermissionStatus;
    disabled?: boolean;
    allowLabel?: string;
    denyLabel?: string;
    statusLabel?: string;
    /** A decision is an intent. Only the host can update status or execute a tool. */
    onDecision: (decision: PermissionDecision) => void;
    children?: Snippet;
    secondary?: Snippet;
  };
</script>

<script lang="ts">
  import './internal/interaction.css';
  let {
    title,
    scope,
    status = 'pending',
    disabled = false,
    allowLabel = '仅允许这一次',
    denyLabel = '拒绝',
    statusLabel,
    onDecision,
    children,
    secondary,
    class: className,
    ...attrs
  }: PermissionRequestProps = $props();
  const id = $props.id();
  function choose(decision: PermissionDecision) {
    if (status === 'pending' && !disabled) onDecision(decision);
  }
</script>

<section
  {...attrs}
  class={['aui-interaction', 'request', className]}
  data-permission={status}
  aria-labelledby={id}
  aria-describedby={id + '-scope'}
>
  <div class="title">
    <svg
      width="19"
      height="19"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M10 1.6c2.2 1.7 4 2.5 7 3v5c0 4.2-2.6 7-7 8.8-4.4-1.8-7-4.6-7-8.8v-5c3-.5 4.8-1.3 7-3Z" />
      {#if status === 'approved'}<path d="m7 9.6 2.1 2L13 8" />{:else if status === 'pending'}<path
          d="M10 8v3.5"
        /><circle cx="10" cy="8" r=".65" />{:else}<path d="m8 8 4 4m-4 0 4-4" />{/if}
    </svg>
    <strong {id}>{title}</strong>
  </div>
  <p id={id + '-scope'}>{scope}</p>
  {@render children?.()}
  {#if status === 'pending'}
    <div class="actions">
      {#if secondary}<div class="secondary">{@render secondary()}</div>{/if}
      <button type="button" {disabled} onclick={() => choose('deny')}>{denyLabel}</button>
      <button type="button" class="accept" {disabled} onclick={() => choose('allow')}>
        {allowLabel}
      </button>
    </div>
  {:else}
    <span role="status">{statusLabel ?? labels[status]}</span>
  {/if}
</section>

<style>
  .request {
    --edge: color-mix(in srgb, currentColor 14%, transparent);
    font-size: 14px;
    line-height: 1.55;
    color: var(--aui-ink);
    background: var(--aui-panel);
    border-radius: 17px;
    min-width: 0;
    padding: 18px;
    border: 1px solid var(--edge);
    overflow-wrap: anywhere;
  }
  .title {
    display: flex;
    align-items: center;
    gap: 9px;
  }
  .title svg {
    flex: none;
    color: var(--aui-active);
  }
  [data-permission='approved'] svg {
    color: var(--aui-success);
  }
  [data-permission='denied'] svg,
  [data-permission='cancelled'] svg {
    color: inherit;
  }
  strong {
    font-weight: 560;
    font-size: 15px;
  }
  p {
    color: color-mix(in srgb, currentColor 73%, transparent);
    margin: 8px 0 0;
  }
  .secondary {
    margin-right: auto;
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    margin-top: 16px;
  }
  button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: transparent;
    border-radius: 22px;
    border: 1px solid var(--edge);
    color: inherit;
    cursor: pointer;
    font: inherit;
    font-weight: 520;
    padding: 6px 14px;
    min-height: 37px;
    transition: background 160ms;
  }
  button:focus-visible {
    outline: 2px solid var(--aui-ink);
    outline-offset: 3px;
  }
  button:hover {
    background: color-mix(in srgb, currentColor 7%, transparent);
  }
  .accept {
    color: var(--aui-panel);
    background: var(--aui-ink);
  }
  .accept:hover {
    background: color-mix(in srgb, var(--aui-ink) 86%, var(--aui-panel));
  }
  button:disabled {
    opacity: 0.6;
    cursor: default;
  }
  span {
    display: block;
    font-size: 13px;
    font-weight: 520;
    margin-top: 10px;
  }
  @container (max-width: 310px) {
    .request {
      padding: 14px;
    }
    .actions {
      gap: 6px;
    }
    button {
      font-size: 13px;
      padding: 6px 11px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    button {
      transition: none;
    }
  }
  @media (pointer: coarse) {
    button {
      min-height: 44px;
    }
  }
</style>
