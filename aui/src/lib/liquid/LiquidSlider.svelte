<script module lang="ts">
  import type { LiquidControlProps } from './surface.svelte.js';
  export type LiquidSliderProps = LiquidControlProps & {
    /** Percentage, 0 through 100. */
    value?: number;
    label?: string;
    onValueChange?: (value: number) => void;
  };
  const travel = 188;
  const move = { springiness: 0.5, wobble: 0.5, stretch: 0.6, trail: 0.35 };
</script>

<script lang="ts">
  import Liquid from '../Liquid.svelte';
  import LiquidItem from '../LiquidItem.svelte';
  import { clamp } from '../internal/motion.svelte.js';
  import { drag } from './drag.js';
  import { surface } from './surface.svelte.js';
  let {
    paused,
    theme = 'auto',
    blur,
    contrast,
    value = $bindable((84 / travel) * 100),
    label = '移动滑块',
    onValueChange
  }: LiquidSliderProps = $props();
  let element = $state<HTMLDivElement>();
  const finish = surface(
    () => element,
    () => theme,
    true
  );
  const current = $derived(clamp(value, 0, 100));
  const x = $derived((current / 100) * travel);
  function change(next: number) {
    const v = clamp(next, 0, 100);
    if (v === current) return;
    value = v;
    onValueChange?.(v);
  }
  function keydown(e: KeyboardEvent) {
    const stops: Record<string, number> = {
      Home: 0,
      End: 100,
      PageUp: current + 10,
      PageDown: current - 10,
      ArrowLeft: current - 1,
      ArrowDown: current - 1,
      ArrowRight: current + 1,
      ArrowUp: current + 1
    };
    if (!Object.hasOwn(stops, e.key)) return;
    e.preventDefault();
    change(stops[e.key]);
  }
</script>

<Liquid class="aui-sl" bind:element {...finish()} {paused} {blur} {contrast}>
  <div class="aui-sl-track" aria-hidden="true"></div>
  <LiquidItem effect="move" {move}>
    <div
      class="aui-sl-thumb"
      role="slider"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(current)}
      tabindex="0"
      style:transform={'translateX(' + x + 'px)'}
      onkeydown={keydown}
      {@attach drag({ position: () => ({ x, y: 0 }), move: (p) => change((p.x / travel) * 100) })}
    ></div>
  </LiquidItem>
</Liquid>
