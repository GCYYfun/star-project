<script module lang="ts">
  import type { Snippet } from 'svelte';
  import type { PermissionDecision } from './PermissionRequest.svelte';
  import type { TaskAction, TaskReceipt } from './task.js';

  export type ActionState =
    | { status: 'waiting_approval' | 'submitted'; action: TaskAction }
    | { status: 'resolved'; receipt: TaskReceipt };

  export type ActionRequestProps = {
    state: ActionState;
    allowLabel?: string;
    denyLabel?: string;
    editLabel?: string;
    onEdit?: (actionId: string) => void;
    onDecision?: (actionId: string, decision: PermissionDecision) => void;
    checking?: boolean;
    onCheck?: (actionId: string) => void;
    children?: Snippet<[TaskAction]>;
    paused?: boolean;
  };
</script>

<script lang="ts">
  import './internal/interaction.css';
  import CircleCheck from '@lucide/svelte/icons/circle-check';
  import CircleAlert from '@lucide/svelte/icons/circle-alert';
  import Clock from '@lucide/svelte/icons/clock';
  import Pencil from '@lucide/svelte/icons/pencil';
  import PermissionRequest from './PermissionRequest.svelte';
  import AgentActivity from './AgentActivity.svelte';

  let {
    state,
    allowLabel = '确认',
    denyLabel,
    editLabel = '修改',
    onEdit,
    onDecision,
    checking = false,
    onCheck,
    children,
    paused
  }: ActionRequestProps = $props();
  const action = $derived(state.status === 'waiting_approval' ? state.action : undefined);
  const receipt = $derived(state.status === 'resolved' ? state.receipt : undefined);
</script>

{#if action}
  {#key action.id}
    <PermissionRequest
      data-action={action.id}
      title={action.title}
      scope={action.description || '仅执行本次操作。'}
      {allowLabel}
      {denyLabel}
      disabled={!onDecision}
      onDecision={(value) => onDecision?.(action.id, value)}
    >
      {#if action.fields.length}
        <dl>
          {#each action.fields as field}
            <dt>{field.label}</dt>
            <dd>{field.value}</dd>
          {/each}
        </dl>
      {/if}
      {#if children}<div class="content">{@render children(action)}</div>{/if}
      {#snippet secondary()}
        {#if onEdit}
          <button type="button" class="edit" onclick={() => onEdit?.(action.id)}>
            <Pencil size={14} />{editLabel}
          </button>
        {/if}
      {/snippet}
    </PermissionRequest>
  {/key}
{:else if state.status === 'submitted'}
  <AgentActivity phase="executing" label="已提交，正在等待结果" {paused} />
{:else if receipt}
  <div class="aui-interaction result" data-receipt={receipt.status} data-action-id={receipt.actionId}>
    <div role="status">
      {#if receipt.status === 'success'}<CircleCheck size={17} />
      {:else if receipt.status === 'unknown'}<Clock size={17} />
      {:else}<CircleAlert size={17} />{/if}
      <span>{receipt.detail}</span>
    </div>
    {#if receipt.status === 'unknown' && onCheck}
      <button
        type="button"
        class="check"
        disabled={checking}
        onclick={() => {
          if (!checking) onCheck?.(receipt.actionId);
        }}
      >
        {checking ? '核对中…' : '核对结果'}
      </button>
    {/if}
  </div>
{/if}

<style>
  dl {
    display: grid;
    grid-template-columns: fit-content(28%) minmax(0, 1fr);
    gap: 7px 18px;
    align-items: baseline;
    border-top: 1px solid var(--edge, currentColor);
    padding: 14px 0 0;
    margin: 14px 0 0;
    line-height: 1.6;
    font-size: 14px;
  }
  dt {
    color: color-mix(in srgb, currentColor 68%, transparent);
    font-size: 13px;
  }
  dd {
    margin: 0;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
    font-variant-numeric: tabular-nums;
  }
  .content {
    min-width: 0;
    margin-top: 14px;
  }
  button,
  .result,
  .result div {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  button {
    font: inherit;
    border: 0;
    cursor: pointer;
    color: inherit;
    padding: 4px 0;
    min-height: 36px;
    background: transparent;
    font-size: 13px;
  }
  .edit {
    color: color-mix(in srgb, currentColor 78%, transparent);
  }
  .edit:hover {
    color: inherit;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .check {
    border: 1px solid color-mix(in srgb, currentColor 20%, transparent);
    border-radius: 20px;
    padding: 6px 14px;
  }
  .check:enabled:hover {
    background: color-mix(in srgb, currentColor 7%, transparent);
  }
  .check:disabled {
    opacity: 0.65;
    cursor: default;
  }
  button:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 3px;
  }
  .result {
    flex-wrap: wrap;
    gap: 10px 16px;
    font-size: 14px;
    line-height: 1.55;
    overflow-wrap: anywhere;
  }
  .result :global(svg) {
    flex: none;
    color: var(--aui-danger);
  }
  [data-receipt='success'] :global(svg) {
    color: var(--aui-success);
  }
  [data-receipt='unknown'] :global(svg) {
    color: var(--aui-warning);
  }
  @media (pointer: coarse) {
    button {
      min-height: 44px;
    }
  }
</style>
