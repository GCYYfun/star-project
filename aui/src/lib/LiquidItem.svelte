<script lang="ts">
  import { untrack } from 'svelte';
  import { useLiquid } from './internal/liquid.js';
  import {
    mapBend,
    mapDissolve,
    mapMorphSprings,
    mapMove,
    type LiquidItemProps
  } from './engines/liquid-gooey/item.js';
  import { IMAGE_MELT_DEFAULTS } from './engines/liquid-gooey/imageMelt.js';
  import { EVOLVE_DEFAULTS, MOVE_DEFAULTS } from './engines/liquid-gooey/observer.js';
  import { easingFunction, resolveTransition } from './engines/liquid-gooey/spring.js';
  import {
    measureRadius,
    normalizeRadius,
    offsetTo,
    roundedRectPath
  } from './engines/liquid-gooey/geometry.js';

  let {
    effect: kind = 'morph',
    morph,
    move,
    bend,
    melt,
    dissolve,
    x = 0,
    y = 0,
    scale = 1,
    transition = 'smooth',
    delay = 0,
    observe = false,
    radius,
    children,
    ...attrs
  }: LiquidItemProps = $props();
  const ctx = useLiquid();
  const ns = 'http://www.w3.org/2000/svg';
  const observed = $derived(
    kind !== 'morph' || observe || morph?.shape || (dissolve != null && dissolve !== false)
  );
  let wrapper: HTMLDivElement;
  let child = $state<HTMLElement>();
  let shape: SVGPathElement | SVGRectElement | undefined;
  let position: { x: number; y: number; s: number } | undefined;

  $effect(() => {
    const update = () => {
      child = wrapper.firstElementChild instanceof HTMLElement ? wrapper.firstElementChild : undefined;
    };
    update();
    const watch = new MutationObserver(update);
    watch.observe(wrapper, { childList: true });
    return () => watch.disconnect();
  });

  // Transform updates and a drag release must preserve the observer's
  // velocity and melt progress. Only the SVG structure is keyed.
  const blendConfig = $derived(
    dissolve === undefined || dissolve === false
      ? undefined
      : typeof dissolve === 'object'
        ? { ...mapDissolve(true), ...dissolve }
        : mapDissolve(dissolve)
  );
  const parameters = $derived({ kind, radius, morph, move, bend, melt });
  const structure = $derived.by(() => {
    const { active, releaseMs, fadeMs, strength, sink, seamBlur, ...fixed } = blendConfig ?? {};
    return JSON.stringify([parameters, blendConfig && fixed, (seamBlur ?? 1) > 0]);
  });
  const frozen = $derived(ctx.paused);
  $effect(() => {
    if (!child || !observed || !ctx.group) return;
    void structure;
    const { kind, radius, morph, move, bend, melt } = untrack(() => parameters);
    const target = child;
    if (kind === 'melt') {
      const image = target instanceof HTMLImageElement ? target : target.querySelector('img');
      const opts = { ...IMAGE_MELT_DEFAULTS, ...melt };
      let remove: (() => void) | undefined;
      const update = () => {
        remove?.();
        const src = opts.src ?? image?.src;
        if (src) remove = ctx.register({ el: target, src, opts });
      };
      const watch = new MutationObserver(update);
      if (image) watch.observe(image, { attributeFilter: ['src'] });
      update();
      return () => {
        remove?.();
        watch.disconnect();
      };
    }
    const blob = document.createElementNS(ns, 'rect');
    blob.style.cssText = 'will-change:transform;transform-box:fill-box;transform-origin:center';
    ctx.portal.appendChild(blob);
    const host = document.createElementNS(ns, 'g');
    const moving = kind === 'move' || kind === 'bend';
    const advanced = morph?.advanced;
    const contact = !moving && untrack(() => blendConfig);
    if (contact) {
      host.setAttribute('opacity', '0');
      ctx.overlay.appendChild(host);
    }
    const blend = contact
      ? {
          host,
          pull: 4,
          blur: 8,
          warp: 26,
          ...contact
        }
      : undefined;
    if (blend) {
      $effect(() => {
        const {
          active = true,
          releaseMs = 240,
          fadeMs,
          strength = 1,
          sink,
          seamBlur
        } = blendConfig ?? {};
        Object.assign(blend, { active, releaseMs, fadeMs, strength, sink, seamBlur });
        ctx.engine.wake();
      });
    }
    const detach = ctx.engine.add({
      target,
      blob,
      radius: radius == null ? undefined : normalizeRadius(radius)[0],
      blobInset: advanced?.blobInset,
      bridgeGrow: advanced?.bridgeGrow,
      blend: frozen ? undefined : blend,
      dynamics:
        frozen || (!moving && !morph?.shape)
          ? undefined
          : {
              evolve: !!morph?.shape,
              move: moving,
              evolveOpts: { ...EVOLVE_DEFAULTS, ...mapMorphSprings(morph), ...advanced?.evolve },
              moveOpts: { ...MOVE_DEFAULTS, ...(kind === 'bend' ? mapBend(bend) : mapMove(move)) }
            }
    });
    return () => {
      detach();
      host.remove();
      blob.remove();
    };
  });

  // Mirror transform-free layout in the shared SVG, so only the silhouette
  // is blurred. Both layers use the same spring sample during interruptions.
  $effect(() => {
    if (observed || !ctx.group) return;
    return () => {
      shape?.remove();
      shape = undefined;
    };
  });

  $effect(() => {
    if (observed) return;
    const group = ctx.group;
    if (!group) return;
    const explicit = radius;
    const target = child ?? wrapper;
    const update = () => {
      const { x, y } = offsetTo(wrapper, group);
      const w = wrapper.offsetWidth,
        h = wrapper.offsetHeight;
      const r = explicit != null ? normalizeRadius(explicit) : measureRadius(target, w, h);
      // Native rounded rects and paths can rasterise differently at
      // subpixel positions. Match the primitive before applying the blur.
      const tag = r.every((v) => v === r[0]) ? 'rect' : 'path';
      if (shape?.localName !== tag) {
        const node = document.createElementNS(ns, tag);
        node.style.cssText = 'transform-box:fill-box;transform-origin:center;will-change:transform';
        // A radius change must preserve the running motion and layer order.
        node.style.transform = wrapper.style.transform;
        if (shape) shape.replaceWith(node);
        else ctx.portal.appendChild(node);
        shape = node;
      }
      if (tag === 'rect') {
        shape.setAttribute('x', String(x));
        shape.setAttribute('y', String(y));
        shape.setAttribute('width', String(w));
        shape.setAttribute('height', String(h));
        shape.setAttribute('rx', String(Math.max(0, Math.min(r[0], w / 2, h / 2))));
      } else {
        shape.setAttribute('d', roundedRectPath(x, y, w, h, r));
      }
    };
    const resize = new ResizeObserver(update);
    resize.observe(wrapper);
    resize.observe(group);
    const watch = new MutationObserver(update);
    watch.observe(target, { attributeFilter: ['style', 'class'] });
    update();
    return () => {
      watch.disconnect();
      resize.disconnect();
    };
  });

  $effect(() => {
    if (observed) {
      position = undefined;
      wrapper.style.removeProperty('transform');
      return;
    }
    const { duration, easing } = resolveTransition(transition, ctx.paused);
    const to = { x, y, s: scale };
    const draw = (nx: number, ny: number, s: number) => {
      position = { x: nx, y: ny, s };
      const transform = `translate(${nx}px, ${ny}px)` + (s === 1 ? '' : ` scale(${s})`);
      wrapper.style.transform = transform;
      if (shape) shape.style.transform = transform;
    };
    const from = position;
    if (!from || duration <= 0 || (from.x === x && from.y === y && from.s === scale)) {
      draw(x, y, scale);
      return;
    }
    const ease = easingFunction(easing);
    const start = performance.now() + delay;
    let raf = 0;
    function animate(now: number) {
      const p = Math.min(1, Math.max(0, (now - start) / duration));
      const t = ease(p);
      draw(
        from!.x + (to.x - from!.x) * t,
        from!.y + (to.y - from!.y) * t,
        from!.s + (to.s - from!.s) * t
      );
      if (p < 1) raf = requestAnimationFrame(animate);
    }
    raf = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(raf);
  });
</script>

<div bind:this={wrapper} data-liquid-item={kind} {...attrs} class={[attrs.class, { observed }]}>
  {@render children?.()}
</div>

<style>
  div {
    display: inline-block;
    vertical-align: middle;
    will-change: transform;
  }
  .observed {
    display: contents;
    will-change: auto;
  }
</style>
