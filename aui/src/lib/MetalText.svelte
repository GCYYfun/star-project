<script module lang="ts">
  import type { Snippet } from 'svelte';
  import type { MetalFxProps } from './engines/metal-fx/types.js';
  import { gaussBlur } from './engines/metal-fx/engine/glow/bake.js';
  import { paintTextRun } from './engines/metal-fx/engine/textMask.js';
  import type { MaskFn } from './engines/metal-fx/engine/renderer/core.js';
  export interface TextInnerShadow {
    offsetY: number;
    blur: number;
    alpha: number;
  }
  const FIGMA_INNER_SHADOW: TextInnerShadow = { offsetY: 1, blur: 0.5, alpha: 0.9 };

  export const METAL_TEXT_DEFAULTS = Object.freeze({
    metalOpacity: 0.62,
    shaderScale: 2.8,
    glowGain: 2.5,
    innerShadow: FIGMA_INNER_SHADOW
  });

  function drawInnerShadow(
    cv: HTMLCanvasElement,
    root: HTMLElement,
    textEl: HTMLElement,
    sh: TextInnerShadow
  ): void {
    const dpr = window.devicePixelRatio || 1;
    const rr = root.getBoundingClientRect();
    const w = Math.max(1, Math.round(rr.width * dpr)),
      h = Math.max(1, Math.round(rr.height * dpr));
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const og = off.getContext('2d', { willReadFrequently: true });
    const g = cv.getContext('2d');
    if (!og || !g) return;
    og.fillStyle = '#fff';
    paintTextRun(og, root, textEl, dpr);
    const d = og.getImageData(0, 0, w, h).data;
    const n = w * h;
    const a = new Float32Array(n);
    for (let i = 0, j = 3; i < n; i++, j += 4) a[i] = d[j] / 255;
    const shift = Math.max(1, Math.round(sh.offsetY * dpr)) * w;
    const rim = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const above = i >= shift ? a[i - shift] : 0;
      // Coverage the shifted glyph doesn't cover — the strip along the top
      // edge. A difference, not a product: on anti-aliased side edges both
      // values are partial and a product lit every edge of every glyph.
      rim[i] = Math.max(0, a[i] - above);
    }
    const blurred = gaussBlur(rim, w, h, sh.blur * dpr);
    cv.width = w;
    cv.height = h;
    cv.style.width = `${rr.width}px`;
    cv.style.height = `${rr.height}px`;
    const img = g.createImageData(w, h);
    const o = img.data;
    for (let i = 0, j = 0; i < n; i++, j += 4) {
      o[j] = 255;
      o[j + 1] = 255;
      o[j + 2] = 255;
      // Inner shadow: clipped to the glyph, so the blur never leaks outside
      // the letterform (it read as a halo, worst when zoomed in).
      o[j + 3] = Math.round(Math.min(1, blurred[i] * a[i] * sh.alpha) * 255);
    }
    g.putImageData(img, 0, 0);
  }

  // MetalFx dresses its root as a button: fill, inset rims (::before/::after)
  // and the inner hairline. Bare text wants none of that — only the glyphs.

  export interface MetalTextProps extends Pick<
    MetalFxProps,
    | 'preset'
    | 'strength'
    | 'theme'
    | 'paused'
    | 'glowGain'
    | 'reflectionTargets'
    | 'shaderScale'
    | 'class'
  > {
    children: Snippet;
    font?: string;
    color?: string;
    innerShadow?: TextInnerShadow | null;
    glow?: boolean;
    metalOpacity?: number;
  }
</script>

<script lang="ts">
  import MetalFx from './MetalFx.svelte';
  let {
    children,
    font = '600 32px/1.2 sans-serif',
    color = '#868686',
    strength = 1,
    glowGain = METAL_TEXT_DEFAULTS.glowGain,
    metalOpacity = METAL_TEXT_DEFAULTS.metalOpacity,
    shaderScale = METAL_TEXT_DEFAULTS.shaderScale,
    innerShadow = FIGMA_INNER_SHADOW,
    glow = false,
    class: className,
    ...attrs
  }: MetalTextProps = $props();
  let text: HTMLSpanElement;
  let metal: MetalFx;
  let version = $state(0);
  const mask = $derived.by((): MaskFn => {
    void version;
    return (ctx, _w, _h, dpr) => {
      if (metal && text) paintTextRun(ctx, metal.getElement(), text, dpr);
    };
  });
  $effect(() => {
    const root = metal.getElement();
    const cv = document.createElement('canvas');
    cv.className = 'metal-fx-text-rim';
    cv.setAttribute('aria-hidden', 'true');
    cv.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;z-index:8';
    const settings = innerShadow;
    if (settings) root.appendChild(cv);
    let active = true;
    const redraw = () => {
      if (!active) return;
      version++;
      if (settings) drawInnerShadow(cv, root, text, settings);
    };
    const resize = new ResizeObserver(redraw);
    resize.observe(root);
    const content = new MutationObserver(redraw);
    content.observe(text, { childList: true, characterData: true, subtree: true, attributes: true });
    document.fonts?.ready.then(redraw);
    window.addEventListener('resize', redraw);
    return () => {
      active = false;
      cv.remove();
      resize.disconnect();
      content.disconnect();
      window.removeEventListener('resize', redraw);
    };
  });
</script>

<MetalFx
  bind:this={metal}
  data-mfx-bare=""
  strength={strength * metalOpacity}
  {glowGain}
  disableGlow={!glow}
  {mask}
  {shaderScale}
  borderRadius={4}
  normalizeHostStyles={false}
  {...attrs}
>
  <span bind:this={text} class={className} style:font style:color>{@render children()}</span>
</MetalFx>

<style>
  span {
    white-space: nowrap;
    letter-spacing: 0;
  }
</style>
