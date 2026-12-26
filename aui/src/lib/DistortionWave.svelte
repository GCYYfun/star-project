<script module lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  import {
    WaveController,
    type PlayOptions,
    type WaveOptions
  } from './engines/distortion-waves/controller.js';
  export interface DistortionWaveProps
    extends WaveOptions, Omit<HTMLAttributes<HTMLDivElement>, keyof WaveOptions | 'children'> {
    children?: Snippet;
    revealedContent?: Snippet;
    overlay?: Snippet;
  }
</script>

<script lang="ts">
  import { untrack } from 'svelte';
  let {
    children,
    revealedContent,
    overlay,
    revealed,
    type,
    source,
    focus,
    waveStyle,
    palette,
    appearance,
    scale,
    cornerRadius,
    scrub,
    capture,
    live,
    prewarm,
    resolution,
    reducedMotion,
    onFinish,
    style = '',
    ...attrs
  }: DistortionWaveProps = $props();
  let root: HTMLDivElement, first: HTMLDivElement;
  let second = $state<HTMLDivElement>();
  const initiallyRevealed = untrack(() => !!revealed && !!revealedContent);
  let controller: WaveController | undefined;

  $effect(() => {
    const instance = new WaveController(
      root,
      first,
      untrack(() => second ?? null)
    );
    controller = instance;
    $effect(() => {
      instance.setRevealedLayer(second ?? null);
      instance.update({
        revealed,
        type,
        source,
        focus,
        waveStyle,
        palette,
        appearance,
        scale,
        cornerRadius,
        scrub,
        capture,
        live,
        prewarm,
        resolution,
        reducedMotion,
        onFinish
      });
    });
    return () => {
      instance.destroy();
      controller = undefined;
    };
  });
  export function play(options?: PlayOptions): void {
    controller?.play(options);
  }
  export function reverse(): void {
    controller?.reverse();
  }
  export function reset(): void {
    controller?.reset();
  }
  export function prepare(): Promise<void> {
    return controller?.prepare() ?? Promise.resolve();
  }
  export function getController(): WaveController | undefined {
    return controller;
  }
</script>

<div
  bind:this={root}
  data-distortion-wave=""
  {...attrs}
  style={'display:grid;isolation:isolate;' + style}
>
  <div
    bind:this={first}
    data-dw-layer="content"
    inert={initiallyRevealed}
    style:opacity={initiallyRevealed ? 0 : 1}
  >
    {@render children?.()}
  </div>
  {#if revealedContent}
    <div
      bind:this={second}
      data-dw-layer="revealed"
      inert={!initiallyRevealed}
      style:opacity={initiallyRevealed ? 1 : 0}
    >
      {@render revealedContent()}
    </div>
  {/if}
  {#if overlay}
    <div data-dw-layer="overlay" data-dw-skip="">{@render overlay()}</div>
  {/if}
</div>

<style>
  [data-dw-layer] {
    grid-area: 1/1;
    min-width: 0;
    min-height: 0;
    isolation: isolate;
  }
  [data-dw-layer='overlay'] {
    isolation: auto;
    position: relative;
    z-index: 2;
    pointer-events: none;
  }
  [data-dw-layer='overlay'] > :global(*) {
    pointer-events: auto;
  }
</style>
