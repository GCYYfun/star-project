<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { PRESETS } from './engines/img-fx/presets/index.js';
  import type { Cycle, CyclePhase, Instance, SampledPalette } from './engines/img-fx/engine/index.js';
  import type {
    ImageGenerationPreset,
    ImageGenerationHandle,
    ImageGenerationProps
  } from './engines/img-fx/types.js';
  import { appearance, measureChild, suspended } from './internal/environment.svelte.js';
  import { clamp, stopped } from './internal/motion.svelte.js';

  let {
    children,
    images,
    alt = '',
    preset = 'pixels-organic',
    theme = 'auto',
    strength = 1,
    speed = 1,
    pixelScale = 1,
    cardBg,
    colors,
    autoReveal = false,
    revealed,
    revealDelayRange = [2, 4],
    revealInitialDelay,
    revealHoldMs = 2000,
    revealFadeOutMs = 300,
    borderRadius,
    paused,
    fragmentShader,
    onCycle,
    onImageError,
    excludeSrcs,
    class: className,
    style = '',
    ...attrs
  }: ImageGenerationProps = $props();

  let root: HTMLDivElement,
    shader: HTMLCanvasElement,
    overlay: HTMLCanvasElement,
    content: HTMLDivElement;
  let width = $state(0),
    height = $state(0);
  const mode = appearance(
    () => root,
    () => theme
  );
  const frozen = suspended(
    () => root,
    () => paused
  );
  const host = measureChild(() => content);
  const sources = $derived((typeof images === 'string' ? [images] : (images ?? [])).filter(Boolean));
  const sourceKey = $derived(JSON.stringify(sources));

  let engine = $state.raw<typeof import('./engines/img-fx/engine/index.js')>();
  let tint = $state.raw<SampledPalette | null>(null);
  let churn = $state<ImageGenerationPreset>();
  let phase = $state<CyclePhase>('idle');
  let target = $state<string | null>(null);
  let failed = $state(false);
  let fallback = $state(false);
  let plainImage = $state(false);
  const palette = $derived(PRESETS[churn ?? preset].modes[mode()]);
  let cycle: Cycle | undefined;
  let queued: Parameters<ImageGenerationHandle['triggerReveal']>[0] | undefined;
  onMount(() => {
    let disposed = false;
    import('./engines/img-fx/engine/index.js').then((module) => {
      if (!disposed) engine = module;
    });
    return () => {
      disposed = true;
    };
  });

  const autoplay = $derived(autoReveal);
  const controlled = $derived(revealed);
  const stop = $derived(frozen());
  const stillRequested = $derived(stopped(paused));
  const playbackMode = $derived(
    controlled === undefined
      ? autoplay
        ? 'automatic'
        : 'manual'
      : stillRequested
        ? 'static'
        : 'controlled'
  );
  const delay = $derived(revealInitialDelay);
  const durations = $derived({
    delayRange: revealDelayRange,
    holdMs: revealHoldMs,
    fadeOutMs: revealFadeOutMs
  });
  const cellScale = $derived(pixelScale);
  const background = $derived(tint?.cardBg ?? cardBg ?? null);
  const customColors = $derived(tint?.colors ?? colors ?? null);
  const shaderSource = $derived(fragmentShader);
  let revision = $state(0);
  function restart() {
    revision = untrack(() => revision) + 1;
  }
  function initialDelay() {
    if (delay == null) return;
    if (typeof delay === 'number') return Math.max(0, delay) * 1000;
    const [lo, hi] = delay;
    return Math.max(0, lo + Math.random() * (hi - lo)) * 1000;
  }

  $effect(() => {
    const api = engine;
    if (!api) return;
    let instance: Instance | undefined;
    try {
      instance = untrack(() =>
        api.createInstance({
          canvas: shader,
          cssWidth: Math.max(width, 1),
          cssHeight: Math.max(height, 1),
          preset: palette,
          strength,
          speed,
          pixelScale,
          cardBg: cardBg ?? null
        })
      );
      instance.reveal = api.createReveal({
        canvas: overlay,
        cssWidth: instance.cssWidth,
        cssHeight: instance.cssHeight,
        shaderCanvas: shader
      });
    } catch (error) {
      if (instance) api.destroyInstance(instance);
      instance = undefined;
      fallback = true;
      console.warn('ImageGeneration is using the plain image fallback', error);
    }
    const inst = instance;
    if (inst) {
      $effect(() => {
        api.updateInstanceSize(inst, Math.max(width, 1), Math.max(height, 1));
        api.setInstanceShader(inst, shaderSource);
        api.renderInstanceOnce(inst);
      });
      // Keep repaints in the order of the reference. The boil samples its
      // previous draw when handing off to the new picture.
      $effect(() => {
        api.setInstancePreset(inst, palette);
        api.renderInstanceOnce(inst);
      });
      $effect(() => {
        api.setInstanceCardBg(inst, background);
        api.renderInstanceOnce(inst);
      });
      $effect(() => {
        api.setInstanceColors(inst, customColors);
        api.renderInstanceOnce(inst);
      });
      $effect(() => api.setInstanceSpeed(inst, speed));
      $effect(() => api.setInstanceStrength(inst, strength));
      $effect(() => {
        api.setInstancePixelScale(inst, cellScale);
        api.renderInstanceOnce(inst);
      });
      $effect(() => api.setInstancePaused(inst, stop));
    }

    $effect(() => {
      // Equivalent arrays created by parent renders must not restart a reveal.
      void sourceKey;
      void revision;
      const mode = playbackMode;
      // A still preview has no exit animation. Invalidate a pending image
      // decode immediately if the parent switches back to the loading frame.
      const showStatic = mode === 'static' && controlled;
      const pool = untrack(() => sources.slice());
      const still = untrack(() => stillRequested);
      plainImage = still || !inst;
      const current = api.createCycle({
        ...untrack(() => durations),
        reveal: still ? null : (inst?.reveal ?? null),
        images: pool,
        initialDelayMs: untrack(initialDelay),
        excludeSrcs: () => excludeSrcs?.(),
        onPhase: (event) => {
          phase = event.phase;
          target = event.src;
          if (event.phase === 'reveal') failed = false;
          if (event.phase === 'visible') {
            failed = false;
            tint = null;
            churn = undefined;
          }
          untrack(() => onCycle?.(event));
        },
        onError: (src, reason) => {
          failed = true;
          target = null;
          untrack(() => onImageError?.(src, reason));
        }
      });
      cycle = current;
      target = null;
      failed = false;
      phase = 'idle';
      tint = null;
      churn = undefined;
      if (queued) {
        current.triggerOnce(queued);
        queued = undefined;
      } else if (showStatic) {
        current.triggerOnce({ hold: 'manual' });
      } else if (mode === 'automatic') {
        if (still) current.triggerOnce({ hold: 'manual' });
        else current.start();
      }
      $effect(() => current.setOptions(durations));
      $effect(() => {
        if (still) {
          // Once explicitly played, switch to the animated renderer.
          if (!stillRequested) restart();
          return;
        }
        current.setPaused(stop, stillRequested);
      });
      if (mode === 'controlled') {
        // The imperative API intentionally ignores a reveal during a fade.
        // For a controlled prop, reconcile the latest request after that fade.
        $effect(() => {
          if (stop) return;
          if (controlled) {
            if (phase === 'idle') current.triggerOnce({ hold: 'manual' });
          } else if (phase === 'idle') current.stop();
          else if (phase !== 'hide') current.triggerHide();
        });
      }
      return () => {
        current.dispose();
        cycle = undefined;
      };
    });
    return () => {
      if (inst) api.destroyInstance(inst);
    };
  });

  export function getElement() {
    return root;
  }
  export function triggerReveal(options: Parameters<ImageGenerationHandle['triggerReveal']>[0] = {}) {
    if (cycle) cycle.triggerOnce(options);
    else queued = options;
  }
  export function triggerHide() {
    queued = undefined;
    cycle?.triggerHide();
  }
  export function isImageActive() {
    return phase !== 'idle';
  }
  export function triggerRegenerate(
    options: Parameters<ImageGenerationHandle['triggerRegenerate']>[0] = {}
  ) {
    if (!engine || !cycle || frozen() || (phase !== 'visible' && phase !== 'reveal')) return;
    if (preset === 'sweep-gradient') churn = Math.random() < 0.5 ? 'pixels-mechanic' : 'pixels-organic';
    if (options.tintFromImage !== false && !fallback)
      tint = engine.samplePaletteFromCanvas(overlay, palette.colors);
    cycle.triggerBoil(
      options.autoReveal === false ? undefined : { autoRevealAfterMs: options.durationMs ?? 4000 }
    );
  }
</script>

<div
  bind:this={root}
  bind:offsetWidth={width}
  bind:offsetHeight={height}
  class={['image-gen-root', className]}
  style={`background:${tint?.cardBg ?? cardBg ?? palette.cardBg};border-radius:${borderRadius ?? (host().radius || 0)}px;${style}`}
  data-preset={preset}
  data-theme={mode()}
  data-phase={phase}
  data-paused={frozen() ? 'true' : undefined}
  data-image-fallback={fallback ? '' : undefined}
  aria-busy={!failed && phase !== 'visible'}
  {...attrs}
>
  <canvas bind:this={shader} class="base" style:opacity={clamp(strength)} aria-hidden="true"></canvas>
  <canvas bind:this={overlay} aria-hidden="true"></canvas>
  {#if target && phase === 'visible'}
    <!-- The engine keeps the cover-fit crop on its overlay. Keep alt text
         available without painting another, differently resampled copy. -->
    <img src={target} {alt} style:opacity={plainImage ? 1 : 0} />
  {/if}
  <div bind:this={content} class="content">{@render children?.()}</div>
</div>

<style>
  .image-gen-root {
    display: inline-grid;
    position: relative;
    isolation: isolate;
    overflow: hidden;
    vertical-align: middle;
    max-width: 100%;
  }
  .content {
    position: relative;
    min-width: 0;
    z-index: 0;
  }
  .content:empty {
    width: 280px;
    max-width: 100%;
    aspect-ratio: 4/3;
  }
  canvas,
  img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    display: block;
    object-fit: cover;
    border-radius: inherit;
    z-index: 2;
  }
  .base {
    z-index: 1;
  }
  [data-image-fallback] .base {
    background: linear-gradient(125deg, #8c72ad, #4a5276, #dbabc1);
    background-size: 200% 100%;
  }
  [data-image-fallback]:not([data-paused]) .base {
    animation: shine 2.8s ease infinite alternate;
  }
  @keyframes shine {
    to {
      background-position: 100% 0;
    }
  }
</style>
