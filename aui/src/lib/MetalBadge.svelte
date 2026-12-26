<script module lang="ts">
  import type { Snippet } from 'svelte';
  import type { MetalFxProps } from './engines/metal-fx/types.js';
  import type { MaskFn } from './engines/metal-fx/engine/renderer/core.js';
  const RADIUS = 55.556;
  const W = 45,
    H = 25;
  const TEXT_W = 26.667,
    TEXT_H = 13.333;
  const PAD_X = (W - TEXT_W) / 2;

  const shadowFor = (k: number, glow: number) =>
    `inset 0px 0px ${8.333 * k}px 0px rgba(255,255,255,${glow}), ` +
    `inset 0px 0px ${8.333 * k}px 0px rgba(255,255,255,${glow}), ` +
    `inset 0px 0px 0px ${0.833 * k}px rgba(255,255,255,0.5), ` +
    `inset 0px ${0.833 * k}px 0px 0px rgba(255,255,255,0.78)`;

  export const METAL_BADGE_DEFAULTS = Object.freeze({
    metalOpacity: 0.8,
    shaderScale: 1.6,

    core: Object.freeze({ r: 46, blur: 100, a: 0.94, size: 49 }),
    gradient: 0,
    glow: 0.41
  });

  export interface MetalBadgeCore {
    r: number;
    blur: number;
    a: number;
    size: number;
  }

  export interface MetalBadgeProps extends Pick<
    MetalFxProps,
    'preset' | 'strength' | 'theme' | 'paused' | 'scale' | 'reflectionTargets' | 'shaderScale' | 'class'
  > {
    children?: Snippet;
    metalOpacity?: number;
    core?: MetalBadgeCore;
    gradient?: number;
    glow?: number;
    textColor?: string;
  }
  const mask: MaskFn = (ctx, w, h, dpr) => {
    ctx.beginPath();
    ctx.roundRect(0, 0, w, h, RADIUS * dpr);
    ctx.fill();
  };
</script>

<script lang="ts">
  import MetalFx from './MetalFx.svelte';
  let {
    children,
    scale = 1,
    strength = 1,
    metalOpacity = METAL_BADGE_DEFAULTS.metalOpacity,
    shaderScale = METAL_BADGE_DEFAULTS.shaderScale,
    core = METAL_BADGE_DEFAULTS.core,
    gradient = METAL_BADGE_DEFAULTS.gradient,
    glow = METAL_BADGE_DEFAULTS.glow,
    textColor = '#323232',
    ...attrs
  }: MetalBadgeProps = $props();
</script>

<MetalFx
  {...attrs}
  strength={strength * metalOpacity}
  {mask}
  {shaderScale}
  glowMode="ring"
  borderRadius={RADIUS * scale}
  style="background:white"
>
  <div
    class="badge"
    style:width={W * scale + 'px'}
    style:height={H * scale + 'px'}
    style:border-radius={RADIUS * scale + 'px'}
  >
    <div
      aria-hidden="true"
      style:background={`radial-gradient(ellipse ${core.size}% ${core.size}% at 50% 50%, white ${core.r}%, transparent ${Math.min(100, core.r + core.blur)}%)`}
      style:opacity={core.a}
    ></div>
    <div
      aria-hidden="true"
      style:background={`linear-gradient(to bottom,rgba(255,255,255,${gradient}),transparent)`}
      style:box-shadow={shadowFor(scale, glow)}
    ></div>
    <span
      style:padding-inline={PAD_X * scale + 'px'}
      style:font-size={12.222 * scale + 'px'}
      style:color={textColor}
    >
      {#if children}{@render children()}{:else}New{/if}
    </span>
  </div>
</MetalFx>

<style>
  .badge,
  span {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .badge > div {
    position: absolute;
    inset: 0;
    pointer-events: none;
    border-radius: inherit;
  }
  span {
    width: 100%;
    height: 100%;
    box-sizing: border-box;
    font-family: Inter, sans-serif;
    white-space: nowrap;
    letter-spacing: 0;
    font-weight: 600;
    line-height: 1.4;
  }
</style>
