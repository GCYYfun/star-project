<script module lang="ts">
  import { streamRate } from './playText.js';
  import type { HTMLAttributes } from 'svelte/elements';
  const states = {
    streaming: '正在回复',
    complete: '回复完成',
    stopped: '已停止回复',
    error: '回复中断'
  };
  export const streamEffects = ['typewriter', 'fade', 'scale', 'rise', 'wave'] as const;
  export type StreamEffect = (typeof streamEffects)[number];
  type Unit = { start: number; value: string; speed: number; delay: number };
  const limit = 64;
  let segmenter: Intl.Segmenter | undefined;

  // The last grapheme may still receive a skin tone, combining mark or ZWJ sequence.
  // Re-segment that boundary only. Keyed nodes keep their original animation clock.
  function append(tail: Unit[], before: string, next: string, speed: number): Unit[] {
    const last = tail.at(-1);
    if (next.length - before.length > 512) return [];
    // Also inspect the settled prefix after an idle gap. A new combining mark
    // belongs to the preceding text, even when that text no longer has a span.
    const from = last?.start ?? Math.max(0, before.length - 64);
    segmenter ??= new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    const delta = Array.from(segmenter.segment(next.slice(from))).filter(
      (unit) => last || from + unit.index >= before.length
    );
    const old = last ? tail.slice(0, -1) : [];
    const stagger = Math.min(30, 160 / Math.max(1, delta.length - 1));
    for (const [i, { segment, index }] of delta.entries()) {
      const delay = last && i === 0 ? last.delay : (i - (last ? 1 : 0)) * stagger;
      old.push({
        start: from + index,
        value: segment,
        delay,
        speed: last && i === 0 ? last.speed : speed
      });
    }
    return old.slice(-limit);
  }

  export type StreamStatus = keyof typeof states;
  export type StreamingMessageProps = Omit<HTMLAttributes<HTMLDivElement>, 'children'> & {
    /** The entire received prefix, including newlines. Rendered literally. */
    text: string;
    status?: StreamStatus;
    /** Animate new arrivals only. The host controls timing and the complete text. */
    effect?: StreamEffect;
    /** Speed of new glyphs, 0.5–2. Does not delay incoming data. */
    speed?: number;
    statusLabel?: string;
    paused?: boolean;
  };
</script>

<script lang="ts">
  import './internal/interaction.css';
  import { untrack } from 'svelte';
  import { stopped } from './internal/motion.svelte.js';
  let {
    text,
    status = 'streaming',
    effect: mode = 'typewriter',
    statusLabel,
    speed = 1,
    paused,
    class: className,
    ...attrs
  }: StreamingMessageProps = $props();
  const writing = $derived(status === 'streaming');
  const still = $derived(stopped(paused));
  let tail = $state.raw<Unit[]>([]);
  let previous: string | undefined;
  let lastEffect: StreamEffect | undefined;
  let wasWriting = false;

  $effect.pre(() => {
    const before = previous;
    const changed = lastEffect !== mode;
    const streaming = writing;
    const received = text;
    const canAnimate =
      !still &&
      mode !== 'typewriter' &&
      !changed &&
      (streaming || (wasWriting && status === 'complete'));
    previous = received;
    lastEffect = mode;
    wasWriting = streaming;
    const units = untrack(() => tail);
    if (!canAnimate || before === undefined || !received.startsWith(before)) {
      if (units.length) tail = [];
      return;
    }
    const batch =
      received === before ? units : append(units, before, received, streamRate(untrack(() => speed)));
    if (batch !== units) tail = batch;
    // One idle cleanup for the entire visible tail. No playback queue or
    // per-token timers. Stop, replacement and unmount cancel it immediately.
    if (batch.length) {
      const cleanup = setTimeout(() => (tail = []), 1000 / Math.min(...batch.map((unit) => unit.speed)));
      return () => clearTimeout(cleanup);
    }
  });
</script>

<div {...attrs} class={['aui-interaction', 'stream', className]} data-stream={status} data-effect={mode}>
  <div class="text" aria-busy={writing} aria-live="off">
    {text.slice(
      0,
      tail[0]?.start
    )}{#each tail as unit (unit.start)}{#if /\s/u.test(unit.value)}{unit.value}{:else}<span
          class="unit"
          style:--delay={unit.delay / unit.speed + 'ms'}
          style:--speed={unit.speed}
        >
          {unit.value}
        </span>{/if}{/each}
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
  .unit {
    display: inline-block;
    transform-origin: 50% 68%;
    animation-duration: calc(520ms / var(--speed));
    animation-timing-function: cubic-bezier(0.18, 0.75, 0.26, 1);
    animation-delay: var(--delay);
    animation-fill-mode: backwards;
  }
  [data-effect='fade'] .unit {
    display: inline;
    animation-name: dissolve;
    animation-timing-function: cubic-bezier(0.2, 0.45, 0.35, 1);
    animation-duration: calc(440ms / var(--speed));
  }
  [data-effect='scale'] .unit {
    animation-name: grow;
  }
  [data-effect='rise'] .unit {
    animation-name: rise;
  }
  [data-effect='wave'] .unit {
    animation-name: wave;
    animation-duration: calc(690ms / var(--speed));
    animation-timing-function: ease-in-out;
  }
  @keyframes dissolve {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }
  @keyframes grow {
    from {
      opacity: 0;
      transform: scale(0.68);
    }
    70% {
      opacity: 1;
      transform: scale(1.035);
    }
    to {
      transform: scale(1);
    }
  }
  @keyframes rise {
    from {
      opacity: 0;
      transform: translateY(0.54em);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }
  @keyframes wave {
    from {
      opacity: 0;
      transform: translate(0.16em, 0.42em);
    }
    38% {
      opacity: 0.95;
      transform: translate(0, -0.22em);
    }
    72% {
      opacity: 1;
      transform: translate(0, 0.055em);
    }
    to {
      transform: translate(0, 0);
    }
  }
  .stream > span {
    display: block;
    color: color-mix(in srgb, currentColor 69%, transparent);
    font-size: 14px;
  }
  .text:not(:empty) + span {
    margin-block-start: 6px;
  }
  [data-stream='error'] > span {
    color: var(--aui-danger);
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
