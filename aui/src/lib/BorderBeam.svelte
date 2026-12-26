<script lang="ts">
  import { beamTransition } from './internal/beam.svelte.js';
  import { untrack } from 'svelte';
  import {
    sizePresets,
    sizeThemePresets,
    generateBeamCSS,
    getPulseDriverConfig
  } from './engines/border-beam/styles.js';
  import { registerPulseInstance } from './engines/border-beam/pulseDriver.js';
  import type { BorderBeamProps } from './engines/border-beam/types.js';
  import type { DitherConfig } from './engines/border-beam/dither/index.js';
  import { appearance, suspended, measureChild, stylesheet } from './internal/environment.svelte.js';
  import { clamp } from './internal/motion.svelte.js';

  let {
    children,
    size = 'md',
    look = 'glow',
    mood,
    done = false,
    success,
    colorVariant = 'colorful',
    theme = 'dark',
    staticColors = false,
    duration,
    active = true,
    paused,
    borderRadius,
    brightness,
    saturation,
    hueRange = 30,
    glowSize = 1,
    strength = 1,
    css = '',
    onActivate,
    onDeactivate,
    ...attrs
  }: BorderBeamProps = $props();

  let root: HTMLDivElement;
  const uid = $props.id();
  const id = uid.replace(/[^\w-]/g, '-');
  const mode = appearance(
    () => root,
    () => theme
  );
  const frozen = suspended(
    () => root,
    () => paused
  );
  const host = measureChild(() => root);
  const pulse = $derived(size === 'pulse-inner' || size === 'pulse-outside');
  const dither = $derived(look === 'dither');
  const enabled = $derived(active && (dither || !done));
  const radius = $derived(borderRadius ?? (host().declaredRadius || sizePresets[size].borderRadius));
  const seconds = $derived(duration ?? (size === 'line' ? 3.1 : pulse ? 2.3 : 1.96));
  const range = $derived(size === 'line' ? Math.min(hueRange, 13) : hueRange);
  const fixed = $derived(colorVariant === 'mono' || staticColors);
  let engine = $state.raw<typeof import('./engines/border-beam/dither/index.js')>();
  const transition = beamTransition({
    element: () => root,
    active: () => enabled,
    paused: () => paused,
    id,
    keyframes: 'beam',
    ditherReady: () => (dither ? !!engine : undefined),
    complete: (on) => (on ? onActivate?.() : onDeactivate?.())
  });
  let staticLine = $state(false);
  // A newly selected line begins at an invisible keyframe. Center it
  // until playback starts. Pausing during playback keeps the actual frame.
  $effect(() => {
    if (enabled && size === 'line' && !dither) {
      staticLine = untrack(frozen);
      $effect(() => {
        if (!frozen()) staticLine = false;
      });
    } else staticLine = false;
  });

  stylesheet(
    () => root,
    () => {
      const config = sizeThemePresets[size][mode()];
      const sheet = dither
        ? `[data-beam="${id}"]{position:relative;border-radius:${radius}px;isolation:isolate;overflow:${size === 'pulse-outside' || success ? 'visible' : 'hidden'}}`
        : generateBeamCSS({
            id,
            borderRadius: radius,
            borderWidth: sizePresets[size].borderWidth,
            duration: seconds,
            strokeOpacity: config.strokeOpacity,
            innerOpacity: config.innerOpacity,
            bloomOpacity: config.bloomOpacity,
            innerShadow: config.innerShadow,
            size,
            colorVariant,
            staticColors: fixed,
            brightness: brightness ?? config.brightness ?? 1.3,
            saturation: saturation ?? config.saturation,
            hueRange: range,
            theme: mode(),
            hairlineOpacity: config.hairlineOpacity,
            glowSize
          });
      return (
        sheet +
        `\n[data-beam="${id}"][data-active][data-paused]{--beam-opacity-${id}:1 !important}` +
        `\n[data-beam="${id}"][data-static-line]{--beam-edge-${id}:1!important;--beam-x-${id}:.5!important;--beam-w-${id}:1.5!important}` +
        css.replaceAll('{id}', id)
      );
    }
  );
  $effect(() => {
    if (!pulse || dither || (!transition.active && !transition.fading) || frozen()) return;
    const config = getPulseDriverConfig(size, mode(), seconds, range, fixed, id);
    if (config) return registerPulseInstance(root, config);
  });

  const options = $derived<DitherConfig>({
    size,
    theme: mode(),
    colorVariant,
    strength,
    duration,
    done,
    success
  });
  const weights = $derived.by(() => {
    const name = mood && typeof mood === 'object' ? mood.mood : mood;
    const amount = mood && typeof mood === 'object' ? clamp(mood.reaction ?? 1) : 1;
    return {
      confused: name === 'confused' || name === 'lost' ? amount : 0,
      frustrated: name === 'frustrated' ? amount : 0
    };
  });
  $effect(() => {
    if (!transition.active || !dither) return;
    if (!engine) {
      let cancelled = false;
      import('./engines/border-beam/dither/index.js').then((module) => {
        if (!cancelled) engine = module;
      });
      return () => {
        cancelled = true;
      };
    }
    const instance = engine.createDither(
      root,
      untrack(() => options),
      untrack(() => weights)
    );
    $effect(() => {
      instance.update(options);
      instance.pause(frozen());
    });
    $effect(() => instance.setMood(weights));
    return () => instance.destroy();
  });
</script>

<div
  bind:this={root}
  {...attrs}
  data-beam={id}
  data-look={look}
  data-active={transition.active ? '' : undefined}
  data-fading={transition.fading ? '' : undefined}
  data-paused={transition.active && frozen() ? '' : undefined}
  data-static-line={staticLine ? '' : undefined}
  style:--beam-strength={clamp(strength)}
  style:--pulse-glow-sx={size === 'pulse-outside'
    ? +clamp(host().width / 350, 0.35, 4).toFixed(3)
    : null}
  style:--pulse-glow-sy={size === 'pulse-outside'
    ? +clamp(host().height / 140, 0.35, 4).toFixed(3)
    : null}
>
  {@render children()}
  {#if !dither}<div data-beam-bloom="" aria-hidden="true"></div>{/if}
</div>

<style>
  :where([data-beam]) {
    width: fit-content;
    max-width: 100%;
  }
</style>
