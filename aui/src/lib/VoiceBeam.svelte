<script module lang="ts">
  import type { VoiceBeamProps } from './engines/voice-glow/types.js';
  import { themePresets, voicePalettes, generateVoiceBeamCSS } from './engines/voice-glow/styles.js';
  import {
    registerVoiceInstance,
    releaseVoicePixels,
    resetVoiceLevel,
    summonVoicePixels,
    type VoiceDriverConfig
  } from './engines/voice-glow/voiceDriver.js';
  import {
    pixelDomeDefault,
    pixelDustDefault,
    pixelGlowDefault,
    resolveVoiceDefaults,
    resolveVoiceStyle
  } from './engines/voice-glow/presets.js';
  import { parseRgb, toTriple } from './engines/voice-glow/color.js';
  const BAND_COLORS = {
    dark: { core: '255, 255, 255', above: '255, 70, 80', mid: '90, 255, 150', below: '80, 140, 255' },
    light: { core: '197, 139, 255', above: '255, 122, 182', mid: '126, 196, 255', below: '45, 255, 171' }
  } as const;

  const BORDER_WIDTH = 1;
  const DEFAULT_RADIUS = 16;

  const WEBKIT_WARP_MAX_AREA = 60_000;

  const IS_WEBKIT =
    typeof navigator !== 'undefined' &&
    /AppleWebKit/.test(navigator.userAgent) &&
    !/Chrome\/|Chromium\/|Edg\/|OPR\//.test(navigator.userAgent);
  const CANVAS_FILTER = (() => {
    if (typeof document === 'undefined') return true;
    const ctx = document.createElement('canvas').getContext('2d');
    return !!ctx && typeof (ctx as { filter?: unknown }).filter === 'string';
  })();
</script>

<script lang="ts">
  import { beamTransition } from './internal/beam.svelte.js';
  import { onMount, untrack } from 'svelte';
  import { appearance, measureChild, suspended, stylesheet } from './internal/environment.svelte.js';
  import { clamp, stopped } from './internal/motion.svelte.js';
  let {
    children,
    type = 'default',
    look: lookProp = 'glow',
    pixelSize: pixelSizeProp,
    pixelGlow: pixelGlowProp,
    pixelDust: pixelDustProp,
    pixelDome: pixelDomeProp,
    pixelMagnet: pixelMagnetProp,
    pixelExitTarget,
    dotSize = 1,
    dotGap = 1,
    dotShape = 'round',
    lineWidth = 1,
    lineGap = 1,
    linePattern = 'rows',
    seeThrough = false,
    texture = 0.6,
    gravity = 1,
    surfaceHeight = 1,
    surfaceCurve = 1,
    surfaceTail = 0,
    surfaceTailPosition = 0.6,
    surfaceTailCurve = 2.4,
    surfaceFade = 0.2,
    scale: scaleProp,
    stream = null,
    level = 0,
    sensitivity = 3.1,
    threshold = 0.015,
    attack = 0.325,
    release = 0.86,
    idle: idleProp,
    breatheDuration = 5.2,
    reach: reachProp,
    spread: spreadProp,
    bands = true,
    flow: flowProp,
    motion = null,
    colorVariant = 'colorful',
    colors,
    tint,
    tintAmount = 1,
    bandColors,
    theme = 'dark',
    staticColors = false,
    hueRange: hueRangeProp,
    hueDuration: hueDurationProp,
    active = true,
    paused,
    processing = false,
    borderRadius: customBorderRadius,
    brightness: brightnessProp,
    saturation: saturationProp,
    glowSize: glowSizeProp,
    strokeOpacity: strokeOpacityProp,
    innerOpacity: innerOpacityProp,
    bloomOpacity: bloomOpacityProp,
    bend: bendProp,
    bandStrength: bandStrengthProp,
    bandWidth: bandWidthProp,
    bandPosition: bandPositionProp,
    bandCurve: bandCurveProp,
    bandSpread: bandSpreadProp,
    bandSkew: bandSkewProp,
    bandOffset: bandOffsetProp,
    bandTail: bandTailProp,
    bandTailPosition: bandTailPositionProp,
    bandTailCurve: bandTailCurveProp,
    bandTailOverflow: bandTailOverflowProp,
    bandAberration: bandAberrationProp,
    distortion: distortionProp,
    distortionDetail: distortionDetailProp,
    glowWidth: glowWidthProp,
    glowHeight: glowHeightProp,
    lobeSpacing: lobeSpacingProp,
    rangeWidth: rangeWidthProp,
    rangeHeight: rangeHeightProp,
    softness: softnessProp,
    coreSize: coreSizeProp,
    coreLight: coreLightProp,
    coreLightWidth: coreLightWidthProp,
    coreLightHeight: coreLightHeightProp,
    strokeScale: strokeScaleProp,
    innerScale: innerScaleProp,
    innerHeight: innerHeightProp,
    bloomScale: bloomScaleProp,
    bloomHeight: bloomHeightProp,
    strength: strengthProp,
    css: extraCss = '',
    onLevel,
    onActivate,
    onDeactivate,
    ...props
  }: VoiceBeamProps = $props();
  let root: HTMLDivElement;
  let halo = $state(false);
  // Keep server and initial client markup identical on older WebKit.
  onMount(() => {
    halo = !CANVAS_FILTER;
  });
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
  const requested = $derived(active);
  const freeze = $derived(frozen());
  // Holding live input keeps the moving palette, bend and fade at the
  // instant of the press. Only a cold start needs the fully visible frame.
  let started = false;
  let cold = $state(false);
  $effect.pre(() => {
    if (!requested || !freeze) cold = false;
    else if (!started) cold = true;
    started = requested;
  });
  const transition = beamTransition({
    element: () => root,
    active: () => requested,
    paused: () => paused,
    id,
    keyframes: 'vb',
    complete: (on) => (on ? onActivate?.() : onDeactivate?.())
  });
  // A growing composer changes height every frame. Only these two size
  // decisions affect the generated sheet and the running voice driver.
  const skipWarp = $derived(IS_WEBKIT && host().width * host().height > WEBKIT_WARP_MAX_AREA);
  const detectedRadius = $derived(host().declaredRadius || DEFAULT_RADIUS);
  const layers = $derived.by(() => {
    const resolvedTheme = mode();
    const reducedMotion = freeze && stopped(undefined);
    const lookPlugin = typeof lookProp === 'object' && lookProp !== null ? lookProp : null;
    const look = lookPlugin ? lookPlugin.name : lookProp === 'dither' ? 'dither' : 'glow';

    const d = resolveVoiceDefaults(type, resolvedTheme, lookPlugin ?? look);
    const sc = Math.max(0.05, scaleProp ?? d.scale);
    const glowSize = glowSizeProp ?? d.glowSize;
    const pixelSize = pixelSizeProp ?? d.pixelSize;
    const pixelMagnet =
      pixelMagnetProp ?? (lookPlugin?.kind === 'pixel' ? (lookPlugin.magnet ?? 0.7) : 0.7);
    const pixelGlow = pixelGlowProp ?? pixelGlowDefault(type, look);
    const pixelDust = pixelDustProp ?? pixelDustDefault(type);
    const pixelDome = pixelDomeProp ?? pixelDomeDefault(type);
    const strokeOpacityMul = strokeOpacityProp ?? d.strokeOpacity;
    const innerOpacityMul = innerOpacityProp ?? d.innerOpacity;
    const bloomOpacityMul = bloomOpacityProp ?? d.bloomOpacity;
    const idle = idleProp ?? d.idle;
    const reach = reachProp ?? d.reach;
    const spread = spreadProp ?? d.spread;
    const flow = (flowProp ?? d.flow) * sc;
    const bend = (bendProp ?? d.bend) * sc;
    const bandStrength = bandStrengthProp ?? d.bandStrength;
    const bandWidth = (bandWidthProp ?? d.bandWidth) * sc;
    const bandPosition = bandPositionProp ?? d.bandPosition;
    const bandCurve = bandCurveProp ?? d.bandCurve;
    const bandSpread = bandSpreadProp ?? d.bandSpread;
    const bandSkew = bandSkewProp ?? d.bandSkew;
    const bandOffset = (bandOffsetProp ?? d.bandOffset) * sc;
    const bandTail = bandTailProp ?? d.bandTail;
    const bandTailPosition = bandTailPositionProp ?? d.bandTailPosition;
    const bandTailCurve = bandTailCurveProp ?? d.bandTailCurve;
    const bandTailOverflow = (bandTailOverflowProp ?? d.bandTailOverflow) * sc;
    const bandAberration = bandAberrationProp ?? d.bandAberration;
    const distortionBase = distortionProp ?? d.distortion;
    const distortionDetail = (distortionDetailProp ?? d.distortionDetail) / sc;
    const glowWidth = (glowWidthProp ?? d.glowWidth) * sc;
    const glowHeight = (glowHeightProp ?? d.glowHeight) * sc;
    const lobeSpacing = (lobeSpacingProp ?? d.lobeSpacing) * sc;
    const rangeWidth = (rangeWidthProp ?? d.rangeWidth) * sc;
    const rangeHeight = (rangeHeightProp ?? d.rangeHeight) * sc;
    const softness = softnessProp ?? d.softness;
    const coreSize = (coreSizeProp ?? d.coreSize) * sc;
    const coreLight = Math.max(0, Math.min(3, coreLightProp ?? d.coreLight));
    const coreLightWidth = coreLightWidthProp ?? d.coreLightWidth;
    const coreLightHeight = coreLightHeightProp ?? d.coreLightHeight;
    const strokeScale = strokeScaleProp ?? d.strokeScale;
    const innerScale = innerScaleProp ?? d.innerScale;
    const innerHeight = innerHeightProp ?? d.innerHeight;
    const bloomScale = bloomScaleProp ?? d.bloomScale;
    const bloomHeight = bloomHeightProp ?? d.bloomHeight;
    const isSurface = lookPlugin?.kind === 'surface';

    const isPixel = look === 'dither' || lookPlugin?.kind === 'pixel';
    const onCanvas = isSurface || isPixel;
    const engine = isPixel ? 'pixel' : isSurface ? 'surface' : 'glow';
    const distortion = onCanvas || skipWarp ? 0 : distortionBase;
    const preset = themePresets[resolvedTheme];
    const finalBorderRadius = customBorderRadius ?? detectedRadius;
    const typeStyle = resolveVoiceStyle(type, resolvedTheme);
    const strength = strengthProp ?? typeStyle.strength ?? preset.strength ?? 1;
    const hueRange = hueRangeProp ?? preset.hueRange ?? 24;
    const hueDuration = hueDurationProp ?? preset.hueDuration ?? 12;
    const finalBrightness = brightnessProp ?? typeStyle.brightness ?? preset.brightness;
    const finalSaturation = saturationProp ?? typeStyle.saturation ?? preset.saturation;
    const css = generateVoiceBeamCSS({
      id,
      borderRadius: finalBorderRadius,
      borderWidth: BORDER_WIDTH,
      strokeOpacity: preset.strokeOpacity * strokeOpacityMul,
      innerOpacity: preset.innerOpacity * innerOpacityMul,
      bloomOpacity: preset.bloomOpacity * bloomOpacityMul,
      innerShadow: preset.innerShadow,
      colorVariant,
      colors,
      brightness: finalBrightness,
      saturation: finalSaturation,
      theme: resolvedTheme,
      hueBase: preset.hueBase ?? 0,
      glowSize: glowSize * sc,
      glowWidth,
      glowHeight,
      strokeScale,
      innerScale,
      innerHeight,
      bloomScale,
      bloomHeight,
      coreSize,
      coreLight,
      coreLightWidth,
      coreLightHeight,
      rangeWidth,
      rangeHeight,
      softness,
      distortion: distortion > 0,
      scale: sc,
      look: engine
    });
    const config: VoiceDriverConfig = {
      id,
      sensitivity: Math.max(0, sensitivity),
      threshold: Math.max(0, Math.min(0.95, threshold)),
      attack: Math.max(0, attack),
      release: Math.max(0, release),
      idle: Math.max(0, Math.min(1, idle)),
      breatheDuration: Math.max(0.2, breatheDuration),
      reach: Math.max(0, reach),
      spread: Math.max(0, spread),
      bands,
      flow,
      lobeSpacing: Math.max(0.1, lobeSpacing),
      bend: Math.max(0, bend),
      bandStrength: Math.max(0, bandStrength),
      bandWidth: Math.max(0, bandWidth),
      bandPosition: Math.max(0, bandPosition),
      bandCurve: Math.max(0.3, bandCurve),
      bandSpread: Math.max(0.05, bandSpread),
      bandSkew: Math.max(-0.9, Math.min(0.9, bandSkew)),
      bandOffset,
      bandTail: Math.max(0, Math.min(1.5, bandTail)),
      bandTailPosition: Math.max(0, Math.min(0.98, bandTailPosition)),
      bandTailCurve: Math.max(0.5, bandTailCurve),
      bandTailOverflow: Math.max(0, bandTailOverflow),
      bandAberration: Math.max(0, Math.min(1, bandAberration)),
      rangeWidth,
      rangeHeight,
      theme: resolvedTheme,
      tint: (tint && parseRgb(tint)) || null,
      tintAmount: Math.max(0, Math.min(1, tintAmount)),
      bandColors: {
        core: (bandColors?.core && toTriple(bandColors.core)) || BAND_COLORS[resolvedTheme].core,
        above: (bandColors?.above && toTriple(bandColors.above)) || BAND_COLORS[resolvedTheme].above,
        mid: (bandColors?.mid && toTriple(bandColors.mid)) || BAND_COLORS[resolvedTheme].mid,
        below: (bandColors?.below && toTriple(bandColors.below)) || BAND_COLORS[resolvedTheme].below
      },
      distortion: Math.max(0, Math.min(1, distortion)),
      coreLight,
      scale: sc,
      radius: finalBorderRadius,
      hueRange: Math.max(0, hueRange),
      hueDuration: Math.max(0.5, hueDuration),
      staticColors: colorVariant === 'mono' ? true : staticColors,
      reducedMotion,
      paused: freeze,
      look,
      lookPlugin,

      palette: voicePalettes[colorVariant][resolvedTheme].map((c, i) => {
        const custom = colors?.[i];
        return (custom && parseRgb(custom)) || parseRgb(c) || [255, 255, 255];
      }),
      saturation: finalSaturation,
      hueBase: preset.hueBase ?? 0,
      pixelSize: Math.max(0.3, pixelSize),
      pixelGlow: Math.max(0, Math.min(1, pixelGlow)),
      pixelDust: Math.max(0, pixelDust),
      pixelDome: Math.max(0, pixelDome),
      pixelMagnet: Math.max(0, Math.min(1, pixelMagnet)),
      dotSize: Math.max(0.1, dotSize),
      dotGap: Math.max(0.3, dotGap),
      dotShape: dotShape === 'square' ? 'square' : 'round',
      lineWidth: Math.max(0.05, lineWidth),
      lineGap: Math.max(0.3, lineGap),
      linePattern: linePattern === 'columns' || linePattern === 'grid' ? linePattern : 'rows',
      seeThrough,
      texture: Math.max(0, Math.min(1, texture)),
      gravity: Math.max(0.05, gravity),
      surfaceHeight: Math.max(0.1, surfaceHeight),
      surfaceCurve: Math.max(-3, Math.min(5, surfaceCurve)),
      surfaceTail: Math.max(-2, Math.min(3, surfaceTail)),
      surfaceTailPosition: Math.max(0, Math.min(0.98, surfaceTailPosition)),
      surfaceTailCurve: Math.max(0.5, surfaceTailCurve),
      surfaceFade: Math.max(0, Math.min(1, surfaceFade)),
      layers: {
        glowWidth,
        glowHeight,
        innerScale,
        innerHeight,
        bloomScale,
        bloomHeight,
        strokeScale,
        softness,
        coreSize,
        innerOpacity: innerOpacityMul,
        bloomOpacity: bloomOpacityMul,
        strokeOpacity: strokeOpacityMul,
        brightness: finalBrightness
      }
    };
    return { css, config, isPixel, onCanvas, distortion, distortionDetail, coreLight, look, strength };
  });

  stylesheet(
    () => root,
    () =>
      layers.css +
      `\n[data-voice-beam="${id}"][data-active][data-still]{--vb-opacity-${id}:1!important}` +
      extraCss.replaceAll('{id}', id)
  );

  let previous: boolean | undefined;
  $effect(() => {
    const show = requested;
    const was = previous;
    previous = show;
    if (was === undefined && !show) return;
    const animate = untrack(() => !frozen());
    if (show && was === false) resetVoiceLevel(root);
    const target = untrack(() => pixelExitTarget);
    let flight = 0;
    if (animate && target && was !== undefined && untrack(() => layers.isPixel)) {
      const box = root.getBoundingClientRect();
      const t = target.getBoundingClientRect();
      const p = {
        x: t.left + t.width / 2 - box.left,
        y: t.top + t.height / 2 - box.top,
        w: t.width,
        h: t.height
      };
      if (!show) releaseVoicePixels(root, p);
      else {
        summonVoicePixels(root, p);
        root.setAttribute('data-arriving', '');
        flight = window.setTimeout(() => root.removeAttribute('data-arriving'), 1200);
      }
    }
    return () => {
      clearTimeout(flight);
      root.removeAttribute('data-arriving');
    };
  });

  // The open driver accepts a normalized motion envelope. This optional
  // sweep is computed here and can be replaced by the caller's own motion.
  function getMotion() {
    if (motion) return typeof motion === 'function' ? motion() : motion;
    if (!processing) return null;
    const t = performance.now() * 0.0028;
    return {
      gather: 1,
      offset: Math.sin(t) * 0.87,
      stretch: Math.abs(Math.cos(t)),
      heldLevel: 0.74,
      cornerFollow: 0.5
    };
  }

  // A spread of host props may invalidate all accessors on every level
  // packet. Keep the registration (including its clock and pixel field)
  // until renderer parameters or the actual stream change.
  const configKey = $derived.by(() => {
    const { lookPlugin: _plugin, ...config } = layers.config;
    return JSON.stringify(config);
  });
  const plugin = $derived(layers.config.lookPlugin);
  const audio = $derived(stream);
  const stillLevel = $derived(freeze && !audio && typeof level === 'number' ? level : undefined);
  $effect(() => {
    if (!transition.active && !transition.fading) return;
    void halo;
    void configKey;
    void plugin;
    const config = untrack(() => layers.config);
    return registerVoiceInstance(
      root,
      config,
      {
        stream: audio,
        stillLevel,
        getMotion,
        getLevel: () => (typeof level === 'function' ? level() : level)
      },
      (value) => onLevel?.(value)
    );
  });
  const distortionDetail = $derived(layers.distortionDetail);
</script>

<div
  bind:this={root}
  {...props}
  data-voice-beam={id}
  data-voice-type={type}
  data-voice-look={layers.look}
  data-voice-halfres=""
  data-active={transition.active ? '' : undefined}
  data-fading={transition.fading ? '' : undefined}
  data-paused={transition.active && freeze ? '' : undefined}
  data-still={freeze && cold ? '' : undefined}
  data-listening={stream ? '' : undefined}
  style:--voice-strength={clamp(layers.strength)}
>
  {@render children()}
  {#if layers.onCanvas}
    {#if layers.isPixel}<canvas data-voice-beam-pixel-glow="" aria-hidden="true"></canvas>{/if}
    <canvas data-voice-beam-surface="" aria-hidden="true"></canvas>
    {#if layers.isPixel}<canvas data-voice-beam-flyers="" aria-hidden="true"></canvas>{/if}
  {:else}
    <div data-voice-beam-bloom="" aria-hidden="true"></div>
    {#if layers.distortion > 0}
      <div data-voice-beam-warp="inner"></div>
      <div data-voice-beam-warp="bloom"></div>
    {/if}
    {#if halo}<canvas data-voice-beam-band-halo="" aria-hidden="true"></canvas>{/if}
    <canvas data-voice-beam-band="" aria-hidden="true"></canvas>
    {#if layers.coreLight > 0}<div data-voice-beam-core=""><div></div></div>{/if}
    {#if layers.distortion > 0}
      <svg aria-hidden="true" width="0" height="0" style="position:absolute;pointer-events:none">
        <filter
          id={`vb-distort-${id}`}
          x="-20%"
          y="-20%"
          width="140%"
          height="140%"
          color-interpolation-filters="sRGB"
        >
          <feTurbulence
            type="fractalNoise"
            baseFrequency={`${(0.012 * distortionDetail).toFixed(4)} ${(0.05 * distortionDetail).toFixed(4)}`}
            numOctaves={2}
            seed={7}
            result="noise"
          />
          <feOffset in="noise" dx="0" dy="0" result="moved" />
          <feColorMatrix
            in="moved"
            type="matrix"
            values="1 0 0 0 0  0 0 0 0 0.5  0 0 0 0 0  0 0 0 0 1"
            result="map"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="map"
            scale={0}
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </svg>
    {/if}
  {/if}
</div>

<style>
  :where([data-voice-beam]) {
    width: fit-content;
    max-width: 100%;
  }
</style>
