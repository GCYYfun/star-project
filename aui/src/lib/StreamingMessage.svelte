<script module lang="ts">
  import type { HTMLAttributes } from 'svelte/elements';
  const states = {
    streaming: '正在回复',
    complete: '回复完成',
    stopped: '已停止回复',
    error: '回复中断'
  };
  export type StreamStatus = keyof typeof states;
  export type StreamingMessageProps = Omit<HTMLAttributes<HTMLDivElement>, 'children'> & {
    /** The entire received prefix, including newlines. Rendered literally. */
    text: string;
    effect?: 'typewriter' | 'fade';
    status?: StreamStatus;
    statusLabel?: string;
    paused?: boolean;
  };
</script>

<script lang="ts">
  import { stopped } from './internal/motion.svelte.js';
  import StreamFade from './internal/StreamFade.svelte';
  let {
    text,
    effect = 'typewriter',
    status = 'streaming',
    statusLabel,
    paused,
    class: className,
    ...attrs
  }: StreamingMessageProps = $props();
  const writing = $derived(status === 'streaming');
</script>

<div {...attrs} class={['stream', className]} data-stream={status}>
  <div class="text" aria-busy={writing} aria-live="off">
    {#if effect === 'fade'}<StreamFade
        {text}
        still={stopped(paused) || status === 'stopped' || status === 'error'}
      />{:else}{text}{/if}{#if writing}<i aria-hidden="true" class={{ still: stopped(paused) }}></i>{/if}
  </div>
  <span role="status" class={{ hidden: writing || status === 'complete' }}>
    {statusLabel ?? states[status]}
  </span>
</div>

<style>
  .stream {
    position: relative;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .text {
    white-space: pre-wrap;
  }
  i {
    display: inline-block;
    width: 0.46em;
    height: 0.46em;
    vertical-align: 0.12em;
    margin-inline-start: 0.22em;
    border-radius: 100%;
    background: currentColor;
  }
  i:not(.still) {
    animation: breath 1.15s ease-in-out infinite alternate;
  }
  @keyframes breath {
    from {
      opacity: 1;
      transform: scale(1);
    }
    to {
      opacity: 0.32;
      transform: scale(0.7);
    }
  }
  span {
    display: block;
    color: color-mix(in srgb, currentColor 69%, transparent);
    font-size: 14px;
  }
  .text:not(:empty) + span {
    margin-block-start: 6px;
  }
  [data-stream='error'] span {
    color: light-dark(#ad352c, #ffa99a);
  }
  .hidden {
    position: absolute;
    inline-size: 1px;
    block-size: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
