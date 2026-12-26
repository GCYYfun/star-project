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
  };
</script>

<script lang="ts">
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
  class={['request', className]}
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
    --ink: light-dark(#191919, #f3f3f3);
    --paper: light-dark(white, #191919);
    font-size: 14px;
    line-height: 1.55;
    color: var(--ink);
    background: var(--paper);
    border-radius: 16px;
    padding: 16px 18px;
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
    color: light-dark(#91600e, #efc074);
  }
  [data-permission='approved'] svg {
    color: light-dark(#18734d, #89d9b2);
  }
  [data-permission='denied'] svg,
  [data-permission='cancelled'] svg {
    color: inherit;
  }
  strong {
    font-weight: 590;
    font-size: 15px;
  }
  p {
    color: color-mix(in srgb, currentColor 73%, transparent);
    margin: 8px 0 0;
  }
  .actions {
    display: flex;
    justify-content: flex-end;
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
    outline: 2px solid var(--ink);
    outline-offset: 3px;
  }
  button:hover {
    background: color-mix(in srgb, currentColor 7%, transparent);
  }
  .accept {
    color: var(--paper);
    background: var(--ink);
  }
  .accept:hover {
    background: color-mix(in srgb, var(--ink) 86%, var(--paper));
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
