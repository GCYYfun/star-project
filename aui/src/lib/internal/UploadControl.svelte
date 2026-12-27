<script lang="ts">
  import { untrack } from 'svelte';
  import Check from '@lucide/svelte/icons/check';
  import RotateCw from '@lucide/svelte/icons/rotate-cw';
  import Square from '@lucide/svelte/icons/square';
  import type { AttachmentUpload, AttachmentUploads } from '../attachmentUploads.svelte.js';

  let {
    file,
    transfer,
    uploads,
    mode,
    paused
  }: {
    file: File;
    transfer: AttachmentUpload;
    uploads: AttachmentUploads;
    mode: 'image' | 'audio' | 'document';
    paused: boolean;
  } = $props();

  const active = $derived(transfer.status === 'uploading');
  // Reserve 100% for an acknowledged transfer. A full byte count can still fail.
  const percent = $derived(
    transfer.status === 'uploading' ? Math.min(99, Math.floor(transfer.progress * 100)) : 0
  );
  const text = $derived(active ? percent + '%' : transfer.status === 'failed' ? '上传失败' : '已取消');
  const action = $derived(active ? '取消上传' : '重试上传');
  // Don't replay success when a completed draft is restored.
  let acknowledge = $state(untrack(() => transfer.status !== 'complete'));
  $effect(() => {
    if (paused && transfer.status === 'complete') acknowledge = false;
  });
</script>

{#if transfer.status !== 'complete'}
  <div class={['transfer', mode, { paused, failed: transfer.status === 'failed' }]}>
    <button
      type="button"
      data-retry={!active || undefined}
      aria-label={action + ' ' + file.name}
      title={action + ' ' + file.name}
      onclick={() => (active ? uploads.cancel(file) : uploads.retry(file))}
    >
      {#if active}
        <svg class="ring" aria-hidden="true" viewBox="0 0 32 32">
          <circle class="track" cx="16" cy="16" r="13" />
          <circle
            class="value"
            cx="16"
            cy="16"
            r="13"
            pathLength="100"
            stroke-dasharray="100"
            stroke-dashoffset={100 - percent}
          />
        </svg>
        <Square size={10} fill="currentColor" strokeWidth={1} />
      {:else}
        <RotateCw size={17} />
      {/if}
    </button>
    {#if active}
      <span
        role="progressbar"
        aria-label={'上传 ' + file.name}
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        {text}
      </span>
    {:else}
      <span role="status">{text}</span>
    {/if}
  </div>
{:else if acknowledge && !paused}
  <div
    class={['transfer', mode, 'done']}
    aria-hidden="true"
    onanimationend={() => (acknowledge = false)}
  >
    <i><Check size={17} strokeWidth={2.6} /></i>
  </div>
{/if}

<style>
  .transfer {
    position: absolute;
    inset: 0;
    pointer-events: none;
    display: flex;
    align-items: center;
    gap: 10px;
    color: var(--aui-ink);
    font-size: 11px;
    line-height: 14px;
    font-weight: 550;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .document {
    padding-left: 11px;
  }
  .document span {
    transform: translateY(10px);
  }
  .audio {
    padding-left: 8px;
    border-radius: 12px;
    background: color-mix(in srgb, CanvasText 5%, var(--aui-panel));
  }
  .failed {
    color: var(--aui-danger);
  }
  .image {
    flex-direction: column;
    justify-content: center;
    gap: 1px;
    color: white;
    background: rgb(0 0 0 / 55%);
    border-radius: 12px;
  }
  .image.failed {
    background: rgb(65 12 12 / 71%);
  }
  button,
  i {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    color: inherit;
    background: color-mix(in srgb, currentColor 9%, transparent);
    position: relative;
  }
  button {
    pointer-events: auto;
    cursor: pointer;
  }
  button:not([data-retry]) {
    background: transparent;
  }
  button:hover {
    background: color-mix(in srgb, currentColor 16%, transparent);
  }
  button:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 1px;
  }
  .paused button {
    transition: none;
  }
  .ring {
    position: absolute;
    width: 100%;
    height: 100%;
    stroke: currentColor;
    fill: none;
    stroke-width: 2.4;
    stroke-linecap: round;
    transform: rotate(-90deg);
  }
  .track {
    opacity: 0.22;
  }
  .value {
    stroke: var(--aui-active);
  }
  .image .value {
    stroke: #84f3d0;
  }
  .transfer:not(.paused) .value {
    transition: stroke-dashoffset 120ms linear;
  }
  .transfer:not(.paused) button[data-retry] :global(svg) {
    animation: retry 200ms cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  .done {
    animation: confirm 640ms cubic-bezier(0.2, 0.8, 0.2, 1) both;
    background: transparent;
  }
  .done i {
    background: var(--aui-active);
    color: Canvas;
  }
  .audio.done {
    justify-content: center;
  }
  @keyframes retry {
    from {
      opacity: 0;
      transform: rotate(-60deg) scale(0.8);
    }
  }
  @keyframes confirm {
    0% {
      opacity: 0;
      scale: 0.95;
    }
    22%,
    64% {
      opacity: 1;
      scale: 1;
    }
    100% {
      opacity: 0;
    }
  }
</style>
