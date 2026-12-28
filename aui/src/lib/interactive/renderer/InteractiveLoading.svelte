<script module lang="ts">
  import type { HTMLAttributes } from 'svelte/elements';
  import type { Snippet } from 'svelte';
  export type InteractiveLoadingProps = Omit<HTMLAttributes<HTMLDivElement>, 'children'> & {
    variant?: 'region' | 'inline';
    status?: 'loading' | 'complete' | 'stopped' | 'error';
    heading?: string;
    label?: string;
    actions?: Snippet;
    children?: Snippet;
    paused?: boolean;
    speed?: number;
  };
</script>

<script lang="ts">
  import { untrack } from 'svelte';
  import { canvasMotion, clamp, stopped } from '../../internal/motion.svelte.js';
  import { appearance } from '../../internal/environment.svelte.js';
  import { paintRim } from './regionRim.js';

  let {
    variant = 'region',
    status = 'loading',
    heading,
    label,
    actions,
    children,
    paused,
    speed = 1,
    class: className,
    ...attrs
  }: InteractiveLoadingProps = $props();

  const messages = { loading: '正在生成', complete: '已完成', stopped: '已停止', error: '未完成' };
  const rate = $derived(clamp(speed, 0, 20));
  const still = $derived(stopped(paused) || rate === 0);
  const busy = $derived(status === 'loading');
  let root: HTMLDivElement;
  let canvas = $state<HTMLCanvasElement>();
  const theme = appearance(
    () => root,
    () => 'auto'
  );
  let previous = untrack(() => status);
  let confirming = $state(false);

  // A completed snapshot mounted from history never crosses this boundary.
  // Turning motion back on also leaves the completed state at rest.
  $effect(() => {
    confirming = !still && previous === 'loading' && status === 'complete' && variant === 'region';
    previous = status;
  });

  canvasMotion(
    () => canvas,
    () => ({ paused: still, speed: rate }),
    (ctx, frame) => paintRim(ctx, frame, theme() === 'light'),
    { intervalMs: 1000 / 30, redraw: theme }
  );
</script>

<div
  {...attrs}
  bind:this={root}
  class={['feedback', variant, className]}
  data-interactive-region={variant === 'region' ? status : undefined}
  data-interactive-loading={busy ? variant : undefined}
  style:--rate={rate || 1}
>
  {#if busy && variant === 'region'}
    <canvas class="rim" bind:this={canvas} aria-hidden="true"></canvas>
  {/if}
  {#if confirming && !still && status === 'complete'}
    <span
      class="ripple"
      data-interactive-ripple=""
      aria-hidden="true"
      onanimationend={() => (confirming = false)}
    ></span>
  {/if}
  <div class="head">
    {#if heading}<strong>{heading}</strong>{/if}
    <span class="phase" role="status" aria-atomic="true">
      {#if variant === 'inline' && busy}
        <span class={['line', { still }]} aria-hidden="true"></span>
      {/if}
      {label ?? messages[status]}
    </span>
    {#if actions}<div class="actions">{@render actions()}</div>{/if}
  </div>
  {@render children?.()}
</div>

<style>
  .feedback {
    --ink: var(--aui-interactive-accent, light-dark(#076b68, #75dad0));
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .region {
    position: relative;
    isolation: isolate;
    box-sizing: border-box;
    border-radius: 16px;
    padding: 14px 20px;
    background: var(--aui-interactive-surface, color-mix(in srgb, currentColor 4%, transparent));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, currentColor 9%, transparent);
    font-variant-numeric: tabular-nums;
    line-height: 1.55;
  }
  .region[data-interactive-loading] {
    box-shadow:
      inset 0 0 0 1px color-mix(in srgb, var(--ink) 18%, transparent),
      0 0 12px color-mix(in srgb, var(--ink) 7%, transparent);
  }
  .rim,
  .ripple {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    border-radius: inherit;
    pointer-events: none;
    color: var(--ink);
  }
  .rim {
    z-index: -1;
  }
  .ripple {
    outline: 1.5px solid color-mix(in srgb, var(--ink) 70%, transparent);
    animation: release calc(820ms / var(--rate)) cubic-bezier(0.22, 0.74, 0.3, 1) both;
  }
  @keyframes release {
    0% {
      opacity: 0.85;
      outline-offset: -1px;
      box-shadow: 0 0 5px 0 color-mix(in srgb, var(--ink) 28%, transparent);
    }
    48% {
      opacity: 0.6;
      outline-offset: 6px;
      box-shadow: 0 0 12px 4px color-mix(in srgb, var(--ink) 18%, transparent);
    }
    100% {
      opacity: 0;
      outline-offset: 13px;
      box-shadow: 0 0 18px 9px color-mix(in srgb, var(--ink) 10%, transparent);
    }
  }
  .head,
  .phase,
  .actions {
    display: flex;
    align-items: center;
  }
  .head {
    min-width: 0;
    gap: min(3%, 10px);
    min-height: 32px;
  }
  strong {
    font-size: 15px;
    font-weight: 600;
    min-width: 0;
  }
  .phase {
    flex: none;
    gap: 9px;
    font-size: 12px;
    color: color-mix(in srgb, currentColor 66%, transparent);
  }
  /* Keep the title and drawing in place when the status gets shorter. */
  .region .phase {
    min-width: 5em;
  }
  [data-interactive-loading] .phase {
    color: var(--ink);
  }
  .actions {
    margin-inline-start: auto;
  }
  .inline {
    display: inline-flex;
    vertical-align: middle;
  }
  .inline .phase {
    font-size: 14px;
    color: color-mix(in srgb, currentColor 74%, transparent);
  }
  .line {
    width: 32px;
    height: 3px;
    border-radius: 4px;
    background: linear-gradient(90deg, transparent, var(--ink), transparent) 0 center / 170% 100%;
    animation: glide calc(1.45s / var(--rate)) ease-in-out alternate infinite;
  }
  .line.still {
    animation: none;
    background-position: center;
  }
  @keyframes glide {
    to {
      background-position: 100% center;
    }
  }
  @media (max-width: 520px) {
    .region {
      padding: 14px;
    }
  }
</style>
