<script module lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  export interface LiquidProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
    children: Snippet;
    /** The measured group, for constraining drags or placing items. */
    element?: HTMLDivElement;
    blur?: number;
    contrast?: number;
    fill?: string;
    shadow?: string;
    filterPadding?: number;
    waviness?: number;
    wavinessFreq?: number;
    paused?: boolean;
    /** Supply SVG filter primitives as a Svelte snippet. */
    filter?: Snippet;
  }
</script>

<script lang="ts">
  import { untrack } from 'svelte';
  import { ObserveEngine } from './engines/liquid-gooey/observer.js';
  import { parseShadow } from './engines/liquid-gooey/shadow.js';
  import type { ImageMeltEntry } from './engines/liquid-gooey/imageMelt.js';
  import ImageMelt from './internal/ImageMelt.svelte';
  import { provideLiquid } from './internal/liquid.js';
  import { suspended } from './internal/environment.svelte.js';

  let {
    children,
    element = $bindable(),
    blur = 6,
    contrast = 18,
    fill = '#fff',
    shadow,
    filterPadding = 24,
    waviness = 0,
    wavinessFreq = 0.018,
    filter,
    paused,
    ...attrs
  }: LiquidProps = $props();
  const uid = $props.id();
  const id = 'liquid-' + uid.replace(/[^\w-]/g, '');
  const layers = $derived(parseShadow(shadow));
  const shadows = $derived(
    layers.filter((s) => s.inset || s.spread !== 0).map((s, i) => ({ ...s, key: 's' + i }))
  );
  const outer = $derived(shadows.filter((s) => !s.inset).reverse());
  const drops = $derived(
    layers
      .filter((s) => !s.inset && s.spread === 0)
      .map((s) => `drop-shadow(${s.x}px ${s.y}px ${s.blur}px ${s.color})`)
      .join(' ')
  );
  const extent = $derived(
    shadows.reduce(
      (m, s) =>
        Math.max(m, Math.max(Math.abs(s.x), Math.abs(s.y)) + s.blur * 1.5 + Math.max(0, s.spread)),
      0
    )
  );
  const pad = $derived(Math.ceil(blur * 3 + extent + filterPadding));
  const intercept = $derived(Math.round((0.5 - (contrast * 5) / 12) * 100) / 100);

  // A new spread object can invalidate an unbound prop. Keep ownership
  // of the actual DOM node here so updates never detach the SVG mirrors.
  let group = $state<HTMLDivElement>();
  $effect(() => {
    element = group;
    return () => {
      element = undefined;
    };
  });
  let portal: SVGGElement, overlay: SVGGElement;
  let width = $state(0),
    height = $state(0);
  const engine = new ObserveEngine(() => group ?? null);
  const frozen = suspended(
    () => group,
    () => paused
  );
  let images = $state.raw<ImageMeltEntry[]>([]);
  provideLiquid({
    get group() {
      return group;
    },
    get portal() {
      return portal;
    },
    get overlay() {
      return overlay;
    },
    get paused() {
      return frozen();
    },
    engine,
    register(item) {
      images = [...untrack(() => images), item];
      return () => {
        images = untrack(() => images).filter((i) => i !== item);
      };
    }
  });
  $effect(() => {
    engine.gooBlur = blur;
    engine.wake();
  });
  $effect(() => () => engine.dispose());
</script>

<div bind:this={group} bind:offsetWidth={width} bind:offsetHeight={height} data-liquid="" {...attrs}>
  <svg data-gooey-svg="" aria-hidden="true" focusable="false" style:filter={drops || null}>
    <defs>
      <filter
        {id}
        filterUnits="userSpaceOnUse"
        x={-pad}
        y={-pad}
        width={width + pad * 2}
        height={height + pad * 2}
        color-interpolation-filters="sRGB"
      >
        {#if filter}
          {@render filter()}
        {:else}
          <feGaussianBlur in="SourceGraphic" stdDeviation={blur} result="blur" />
          <feColorMatrix
            in="blur"
            type="matrix"
            values={'1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 ' + contrast + ' ' + intercept}
            result="goo"
          />
          <feComposite
            in="SourceGraphic"
            in2="goo"
            operator="atop"
            result={waviness > 0 ? 'base' : 'shape'}
          />
          {#if waviness > 0}
            <feTurbulence
              type="fractalNoise"
              baseFrequency={wavinessFreq}
              numOctaves={2}
              seed="7"
              result="noise"
            />
            <feDisplacementMap
              in="base"
              in2="noise"
              scale={waviness * 2}
              xChannelSelector="R"
              yChannelSelector="G"
              result="shape"
            />
          {/if}
          {#if shadows.length}
            <feColorMatrix
              in="shape"
              type="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 60 -29.5"
              result="bin"
            />
            {#each shadows as { key, ...s }}
              {#if s.spread !== 0}
                <feMorphology
                  in="bin"
                  operator={s.spread > 0 === s.inset ? 'erode' : 'dilate'}
                  radius={Math.abs(s.spread)}
                  result={key + 'spread'}
                />
              {/if}
              <feOffset
                in={s.spread !== 0 ? key + 'spread' : 'bin'}
                dx={s.x}
                dy={s.y}
                result={key + 'offset'}
              />
              <feGaussianBlur in={key + 'offset'} stdDeviation={s.blur / 2} result={key + 'blur'} />
              {#if s.inset}<feComposite
                  in="bin"
                  in2={key + 'blur'}
                  operator="out"
                  result={key + 'band'}
                />{/if}
              <feFlood flood-color={s.color} result={key + 'color'} />
              <feComposite
                in={key + 'color'}
                in2={key + (s.inset ? 'band' : 'blur')}
                operator="in"
                result={key}
              />
            {/each}
            <feMerge>
              {#each outer as s}<feMergeNode in={s.key} />{/each}
              <feMergeNode in="shape" />
              {#each shadows as s, i}
                {#if s.inset}<feMergeNode in={'s' + i} />{/if}
              {/each}
            </feMerge>
          {/if}
        {/if}
      </filter>
    </defs>
    <g bind:this={portal} id={id + '-sil'} filter={'url(#' + id + ')'} {fill}></g>
  </svg>
  <svg data-gooey-overlay="" aria-hidden="true" focusable="false">
    <defs>
      <mask
        id={id + '-mask'}
        maskUnits="userSpaceOnUse"
        style="mask-type:alpha"
        x={-pad}
        y={-pad}
        width={width + pad * 2}
        height={height + pad * 2}
      >
        <use href={'#' + id + '-sil'} />
      </mask>
    </defs>
    <g mask={'url(#' + id + '-mask)'}><g bind:this={overlay}></g></g>
  </svg>
  {@render children()}
  {#if group && images.length >= 2}
    <ImageMelt {group} first={images[0]} second={images[1]} {width} {height} paused={frozen()} />
  {/if}
</div>

<style>
  [data-liquid] {
    position: relative;
    isolation: isolate;
  }
  svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: visible;
    pointer-events: none;
  }
  [data-gooey-svg] {
    z-index: -1;
    will-change: filter, transform;
  }
  [data-gooey-overlay] {
    z-index: 1;
  }
</style>
