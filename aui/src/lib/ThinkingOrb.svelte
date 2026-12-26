<script lang="ts">
  import { prefersReducedMotion } from 'svelte/motion';
  import { paintFrame, type OrbTint } from './engines/thinking-orbs/engine/core.js';
  import { scaleCounts, scaleRadii } from './engines/thinking-orbs/engine/profiles.js';
  import { MODE_FRAMES } from './engines/thinking-orbs/engine/registry.js';
  import { resolvePreset } from './engines/thinking-orbs/presets.js';
  import type { ThinkingOrbProps } from './engines/thinking-orbs/types.js';
  import { canvasMotion, stopped } from './internal/motion.svelte.js';
  import { appearance } from './internal/environment.svelte.js';

  let {
    state = 'working',
    size = 64,
    theme = 'auto',
    speed = 1,
    paused,
    color,
    dots = 1,
    dotSize = 1,
    opts,
    frame,
    gravity,
    style = '',
    'aria-label': label,
    ...rest
  }: ThinkingOrbProps = $props();
  let canvas: HTMLCanvasElement;
  const mode = appearance(
    () => canvas,
    () => theme
  );
  const preset = $derived(resolvePreset(state, size));
  const settings = $derived.by(() => {
    let config = preset.opts;
    if (dots !== 1) config = scaleCounts(config, Math.max(0.1, dots));
    if (dotSize !== 1) config = scaleRadii(config, Math.max(0.1, dotSize));
    return { ...config, ...opts };
  });

  function parseTint(value?: string): OrbTint | undefined {
    if (!value) return;
    let hex = value.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)?.[1];
    if (hex) {
      if (hex.length === 3) hex = hex.replace(/./g, (c) => c + c);
      const rgb = parseInt(hex, 16);
      return { r: rgb >> 16, g: (rgb >> 8) & 255, b: rgb & 255 };
    }
    const rgb = value.match(/^rgba?\(\s*([\d.]+)[, ]+\s*([\d.]+)[, ]+\s*([\d.]+)/i);
    if (rgb) return { r: Number(rgb[1]), g: Number(rgb[2]), b: Number(rgb[3]) };
  }
  const tint = $derived(parseTint(color));
  $effect(() => {
    if (!gravity || stopped(paused)) return;
    const options = gravity;
    let dispose: (() => void) | undefined;
    let cancelled = false;
    import('./engines/thinking-orbs/gravity.js').then(({ attachGravity }) => {
      if (!cancelled) dispose = attachGravity(canvas, options);
    });
    return () => {
      cancelled = true;
      dispose?.();
    };
  });
  canvasMotion(
    () => canvas,
    () => ({ paused, speed }),
    (ctx) => {
      const geometry = frame ?? MODE_FRAMES[preset.mode];
      // The shared wall clock keeps separate orbs in phase even if mounted at
      // different times. Only the reduced-motion illustration uses t = 0.6.
      const t =
        prefersReducedMotion.current && paused !== false
          ? 0.6
          : (performance.now() / 1000) * (preset.speed * speed);
      paintFrame(ctx, geometry(size, t, settings), mode() === 'dark', tint);
    },
    { intrinsicSide: () => size }
  );
</script>

<canvas
  bind:this={canvas}
  role="img"
  aria-label={label ?? state}
  data-orb={state}
  style={`display:block;width:${size}px;height:${size}px;${style}`}
  {...rest}
></canvas>
