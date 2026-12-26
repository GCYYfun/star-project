<script lang="ts">
  import { untrack } from 'svelte';
  import type { MetalFxProps } from './engines/metal-fx/types.js';
  import { appearance, measureChild, suspended } from './internal/environment.svelte.js';
  import { clamp } from './internal/motion.svelte.js';
  import { glowMaskData, lights } from './internal/metal.js';
  import { ensureStylesInjected } from './engines/metal-fx/styles.js';
  import { attachMetalBend } from './engines/metal-fx/bend.js';
  import {
    isMetalFxSupported,
    CIRCLE_SHADER_SCALE,
    PILL_SHADER_SCALE,
    type MetalFxInstance
  } from './engines/metal-fx/engine/renderer/core.js';
  import {
    createInstance,
    destroyInstance,
    refreshInstanceDpr,
    registerGlowInstance,
    setMaterial,
    unregisterGlowInstance,
    updateInstance
  } from './engines/metal-fx/engine/renderer/loop.js';
  import { PRESETS } from './engines/metal-fx/engine/presets.js';
  import {
    RIM_DEFAULTS,
    injectRim,
    updateRim,
    removeRim,
    type RimHandles
  } from './engines/metal-fx/engine/rim.js';
  import { injectGlow, carryGlowState, updateGlowMask } from './engines/metal-fx/engine/glow/glow.js';
  import { subscribeGlowConfig } from './engines/metal-fx/engine/glow/config.js';
  import { attachCursorLight, detachCursorLight } from './engines/metal-fx/engine/cursor/light.js';
  import {
    addReflectionTarget,
    removeReflectionTarget
  } from './engines/metal-fx/engine/reflection/paint.js';
  import { scheduleReflectionPaint } from './engines/metal-fx/engine/reflection/reflectionScheduler.js';

  let {
    children,
    variant = 'button',
    preset = 'chromatic',
    theme = 'auto',
    strength = 1,
    glowGain = 1,
    paused,
    borderRadius,
    normalizeHostStyles = true,
    reflectionTargets,
    disableGlow = false,
    innerShadow,
    shaderScale,
    ringCssPx,
    scale = 1,
    mask,
    glowMode = 'mask',
    bend = false,
    class: className,
    ...attrs
  }: MetalFxProps = $props();

  let root: HTMLDivElement,
    canvas: HTMLCanvasElement,
    glow: HTMLDivElement,
    rim: HTMLDivElement,
    content: HTMLDivElement;
  let width = $state(0),
    height = $state(0);
  let supported = $state(false);
  let ready = $state(false);
  const mode = appearance(
    () => root?.parentElement ?? undefined,
    () => theme
  );
  const frozen = suspended(
    () => root,
    () => paused
  );
  const host = measureChild(() => content);
  const shape = $derived(variant === 'circle' ? 'circle' : 'pill');
  const material = $derived(PRESETS[preset].modes[mode()]);
  const size = $derived({
    cssWidth: Math.max(1, width),
    cssHeight: Math.max(1, height),
    cornerRadius: clamp(
      shape === 'circle' ? Math.min(width, height) / 2 : (borderRadius ?? host().radius),
      0,
      Math.min(width, height) / 2
    )
  });

  $effect(() => {
    if (!isMetalFxSupported()) return;
    ensureStylesInjected();
    let handles: ReturnType<typeof injectGlow> | undefined;
    let rimHandles: RimHandles | null = null;
    let instance: MetalFxInstance;
    try {
      instance = untrack(() =>
        createInstance({
          hostCanvas: canvas,
          ...size,
          kind: shape,
          preset: material,
          paused: frozen(),
          shaderScale,
          ringCssPx,
          scale,
          mask,
          onFirstCopy: () => {
            ready = true;
          },
          onComposite: () => {
            if (handles) updateGlowMask(handles, instance.deform);
            if (rimHandles) updateRim(rimHandles, instance.deform);
          }
        })
      );
    } catch (error) {
      console.warn('MetalFx could not initialize WebGL2', error);
      return;
    }
    supported = true;
    let generation = $state(0);
    const unsubscribe = subscribeGlowConfig((markup) => {
      if (markup) generation++;
    });
    const dpr = () => {
      if (refreshInstanceDpr(instance)) generation++;
      listen();
    };
    let media: MediaQueryList;
    function listen() {
      media = matchMedia(`(resolution:${devicePixelRatio || 1}dppx)`);
      media.addEventListener('change', dpr, { once: true });
    }
    listen();
    attachCursorLight();

    $effect(() => {
      setMaterial(instance, material);
      updateInstance(instance, {
        ...size,
        kind: shape,
        mask: mask ?? null,
        scale,
        paused: frozen(),
        shaderScale:
          shaderScale ?? (shape === 'circle' ? CIRCLE_SHADER_SCALE : PILL_SHADER_SCALE) * scale,
        ringCssPx: ringCssPx ?? (shape === 'circle' ? 2 : 1) * scale,
        opacityMul: clamp(strength),
        glowGain: Math.max(0, glowGain)
      });
    });
    $effect(() => {
      void generation;
      const dims = {
        width: size.cssWidth,
        height: size.cssHeight,
        cornerRadius: size.cornerRadius,
        kind: shape
      } as const;
      if (!disableGlow) {
        const before = handles;
        handles = injectGlow(glow, {
          ...dims,
          scale,
          ...glowMaskData(dims.width, dims.height, glowMode === 'ring' ? undefined : mask)
        });
        if (before) carryGlowState(before, handles);
        lights.set(instance, { handles, theme: mode() });
        registerGlowInstance(instance);
      } else handles = undefined;
      if (innerShadow) {
        const options = innerShadow === true ? RIM_DEFAULTS : { ...RIM_DEFAULTS, ...innerShadow };
        rimHandles = injectRim(
          rim,
          { ...dims, ring: ringCssPx ?? (shape === 'circle' ? 2 : 1) * scale },
          options
        );
      }
      return () => {
        lights.delete(instance);
        unregisterGlowInstance(instance);
        glow.replaceChildren();
        removeRim(rimHandles);
        rimHandles = null;
      };
    });
    $effect(() => {
      if (bend && !frozen()) return attachMetalBend(root);
    });
    $effect(() => {
      if (!reflectionTargets || mode() !== 'dark') return;
      const targets: HTMLElement[] = [];
      for (const target of reflectionTargets) {
        if (!target) continue;
        const el = target instanceof HTMLElement ? target : target.ref;
        if (!el) continue;
        targets.push(el);
        addReflectionTarget(
          el,
          instance,
          root,
          target instanceof HTMLElement ? 1 : (target.strength ?? 1)
        );
      }
      instance.onAfterFrame = scheduleReflectionPaint;
      return () => {
        instance.onAfterFrame = undefined;
        targets.forEach((el) => removeReflectionTarget(el));
      };
    });
    return () => {
      unsubscribe();
      media.removeEventListener('change', dpr);
      detachCursorLight();
      destroyInstance(instance);
    };
  });
  export function getElement() {
    return root;
  }
</script>

<div
  bind:this={root}
  bind:offsetWidth={width}
  bind:offsetHeight={height}
  {...attrs}
  class={[supported ? 'metal-fx-root' : 'metal-fx-fallback', className]}
  data-variant={variant}
  data-shape={shape}
  data-theme={mode()}
  data-metal-fx-unsupported={!supported ? '' : undefined}
  data-paused={frozen() ? 'true' : undefined}
  data-normalize={normalizeHostStyles ? 'true' : 'false'}
  style:--mfx-strength={clamp(strength)}
  style:--mfx-radius={size.cornerRadius + 'px'}
  style:border-radius={supported ? size.cornerRadius + 'px' : null}
  style:opacity={supported ? Number(ready) : null}
  style:visibility={supported && !ready ? 'hidden' : null}
  style:transition={supported && ready && !frozen() ? 'opacity 0.15s ease-out' : null}
>
  <canvas bind:this={canvas} class="metal-fx-canvas" aria-hidden="true"></canvas>
  <div class="metal-fx-inner" style="inset:3px" aria-hidden="true"></div>
  <div bind:this={glow} class="glow" aria-hidden="true"></div>
  <div bind:this={rim} class="rim" aria-hidden="true"></div>
  <div bind:this={content} class="metal-fx-content">{@render children()}</div>
</div>

<style>
  .metal-fx-fallback {
    position: relative;
    display: inline-flex;
  }
  .metal-fx-fallback > :not(.metal-fx-content) {
    display: none;
  }
  .rim,
  .glow {
    position: absolute;
    inset: 0;
    pointer-events: none;
    border-radius: inherit;
    z-index: 3;
  }
  .rim {
    z-index: 4;
  }
  [data-mfx-bare].metal-fx-root {
    background: transparent !important;
  }
  [data-mfx-bare].metal-fx-root::before,
  [data-mfx-bare].metal-fx-root::after {
    box-shadow: none !important;
  }
  [data-mfx-bare] .metal-fx-inner {
    display: none;
  }
  [data-mfx-bare] canvas {
    z-index: 6;
  }
  [data-mfx-bare] .glow {
    z-index: 7;
  }
</style>
