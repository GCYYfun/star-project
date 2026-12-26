<script lang="ts">
  import { untrack } from 'svelte';
  import { on } from 'svelte/events';
  import { prefersReducedMotion } from 'svelte/motion';
  import { appearance } from './internal/environment.svelte.js';
  import { canvasMotion, stopped } from './internal/motion.svelte.js';
  import { acquireAnalyser } from './engines/voice-ring/audio.js';
  import { ACCENT_COLORS, EMOTION_COLORS, GlowFollower } from './engines/voice-ring/emotion.js';
  import { bendFrame, bendRadius, bendReach } from './engines/voice-ring/engine/bend.js';
  import { EdgeBounce, LEAN_DEFAULTS, leanFrame, leanReach } from './engines/voice-ring/engine/lean.js';
  import { paintFrame, type OrbTint } from './engines/voice-ring/engine/paint.js';
  import { PRESETS, resolvePreset } from './engines/voice-ring/presets.js';
  import type { VoiceOrbProps } from './engines/voice-ring/types.js';
  import { VoiceFollower } from './engines/voice-ring/voice.js';
  let {
    type = 'orbit',
    state: status = 'listening',
    size = 160,
    stream,
    analyser,
    level,
    sensitivity = 0.85,
    threshold = 0.04,
    attack,
    release = 0.32,
    idle = 0.1,
    calm = 0.4,
    voiceSpeed: voiceSpeedProp,
    emotion = null,
    emotionColors,
    saturation = 2,
    accent = null,
    gradientAngle = 99,
    gradientSpin = 12,
    neutral = 1,
    colorBrightness = 1.02,
    colorHue = 0,
    gradientStart = 0.1,
    gradientWidth = 0.6,
    direction,
    directionMove,
    directionPull,
    directionDeform,
    directionSquash,
    directionLens,
    directionStretch,
    directionSplit,
    directionBlur,
    directionBounce,
    directionMargin: marginProp,
    directionBounds,
    hoverBend = false,
    theme = 'auto',
    speed = 1,
    paused,
    color,
    dots = 1,
    dotSize: dotSizeProp,
    opts: optsOverride,
    frame: customFrame,
    onLevel,
    style = '',
    'aria-label': ariaLabel,
    ...rest
  }: VoiceOrbProps = $props();

  function parseTint(color: string | undefined): OrbTint | undefined {
    if (!color) return undefined;
    const hex = color.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (hex) {
      let h = hex[1];
      if (h.length === 3) h = h.replace(/./g, (c) => c + c);
      const n = parseInt(h, 16);
      return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
    }
    const fn = color.trim().match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
    if (fn) return { r: Number(fn[1]), g: Number(fn[2]), b: Number(fn[3]) };
    return undefined;
  }

  const LABELS: Record<string, string> = {
    idle: 'Waiting',
    listening: 'Listening',
    speaking: 'Speaking',
    processing: 'Thinking'
  };

  const HOVER_BEND = 0.55;
  let canvas: HTMLCanvasElement;
  const mode = appearance(
    () => canvas,
    () => theme
  );
  let dark = $state(true);
  const follower = new VoiceFollower();
  const glower = new GlowFollower();
  let bounce = new EdgeBounce();
  const tint = $derived(parseTint(color));
  const directionMargin = $derived(marginProp ?? PRESETS[type].margin ?? 32);
  const preset = $derived(resolvePreset(type, size, dots, dotSizeProp ?? PRESETS[type].dotSize ?? 1));
  const opts = $derived({ ...preset.opts, ...optsOverride });
  const inputs = $derived.by(() => {
    const emotionTint = emotion ? (emotionColors?.[emotion] ?? EMOTION_COLORS[emotion]) : null;

    const colors = {
      saturation: Math.min(1, saturation),
      vivid: Math.max(0, Math.min(1, saturation - 1)),
      brightness: colorBrightness,
      hue: colorHue,
      start: gradientStart,
      width: gradientWidth,
      accent: accent ? ACCENT_COLORS[accent] : null,
      angle: gradientAngle,
      spin: gradientSpin,
      neutral,
      size
    };

    const typeLean = PRESETS[type in PRESETS ? type : 'orbit'].lean ?? {};

    return {
      state: status,
      level,
      analyser,
      sensitivity,
      threshold,
      attack: attack ?? PRESETS[type in PRESETS ? type : 'orbit'].attack ?? 0.06,
      release,
      idle,
      calm,
      voiceSpeed: voiceSpeedProp ?? PRESETS[type in PRESETS ? type : 'orbit'].voiceSpeed ?? 1,
      onLevel,
      emotionTint,
      colors,
      direction,
      bounds: directionBounds,
      bend:
        hoverBend === true
          ? HOVER_BEND
          : typeof hoverBend === 'number'
            ? Math.max(0, Math.min(1, hoverBend))
            : 0,

      lean: {
        move: directionMove ?? typeLean.move ?? LEAN_DEFAULTS.move,
        pull: directionPull ?? typeLean.pull ?? LEAN_DEFAULTS.pull,
        deform: directionDeform ?? typeLean.deform ?? LEAN_DEFAULTS.deform,
        squash: directionSquash ?? typeLean.squash ?? LEAN_DEFAULTS.squash,
        lens: directionLens ?? typeLean.lens ?? LEAN_DEFAULTS.lens,
        stretch: directionStretch ?? typeLean.stretch ?? LEAN_DEFAULTS.stretch,
        split: directionSplit ?? typeLean.split ?? LEAN_DEFAULTS.split,
        blur: directionBlur ?? typeLean.blur ?? LEAN_DEFAULTS.blur,
        bounce: directionBounce ?? typeLean.bounce ?? LEAN_DEFAULTS.bounce
      }
    };
  });
  const reach = $derived(direction == null ? 0 : leanReach(inputs.lean, size));
  let room = $state([Infinity, Infinity]);
  const left = $derived(Math.min(reach, room[0]));
  const right = $derived(Math.min(reach, room[1]));
  const padL = $derived(reach ? left + directionMargin : 0);
  const padR = $derived(reach ? right + directionMargin : 0);

  // The original samples available space on the paint clock. In a scaled
  // container a resize can otherwise advance the voice envelope mid-frame.
  let measuredAt = -Infinity;
  function measureRoom() {
    const now = performance.now();
    if (!reach || now - measuredAt < 500) return;
    measuredAt = now;
    const box = canvas.getBoundingClientRect().left + padL;
    const bounds = directionBounds?.getBoundingClientRect();
    const l = Math.max(0, Math.floor(box - (bounds?.left ?? 0) - directionMargin));
    const r = Math.max(
      0,
      Math.floor((bounds?.right ?? document.documentElement.clientWidth) - box - size - directionMargin)
    );
    if (Math.abs(room[0] - l) > 1 || Math.abs(room[1] - r) > 1) room = [l, r];
  }

  const pointer = { x: 0, y: 0, over: false };
  const followsPointer = $derived(Boolean(hoverBend) && !stopped(paused));
  $effect(() => {
    if (!followsPointer || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    const move = on(window, 'pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      const r = canvas.getBoundingClientRect();
      const k = (size + padL + padR) / (r.width || 1);
      pointer.x = (e.clientX - r.left) * k - padL;
      pointer.y = (e.clientY - r.top) * k;
      pointer.over = true;
    });
    const leave = on(document.documentElement, 'pointerleave', () => {
      pointer.over = false;
    });
    return () => {
      move();
      leave();
      pointer.over = false;
    };
  });

  let ownAnalyser = $state.raw<AnalyserNode | null>(null);
  $effect(() => {
    if (!stream) return;
    const lease = acquireAnalyser(stream);
    ownAnalyser = lease?.analyser ?? null;
    return () => {
      lease?.release();
      ownAnalyser = null;
    };
  });

  let press = 0,
    bend = 0,
    bx = 0,
    by = 0;
  // Live inputs (level, direction, colour and pointer) belong to the next
  // animation sample. Rebuilding the follower on each input double-counts time.
  const geometry = $derived(
    JSON.stringify([
      type,
      size,
      reach,
      left,
      right,
      padL,
      padR,
      directionMargin,
      dark,
      speed,
      Boolean(stream || analyser || level != null || status === 'processing'),
      color,
      dots,
      dotSizeProp,
      optsOverride
    ])
  );
  const override = $derived(customFrame);
  canvasMotion(
    () => canvas,
    () => ({ paused }),
    (ctx, { delta, width, height, paused: still }) => {
      const dt = Math.min(0.05, delta || 1 / 60);
      ctx.scale(width / (size + padL + padR), height / size);
      ctx.translate(padL, 0);
      const src = inputs;

      const hears = src.state === 'listening' || src.state === 'speaking';
      const node = ownAnalyser ?? src.analyser ?? null;
      if (!hears) follower.readSilence();
      else if (node) follower.readAnalyser(node, src.sensitivity * preset.gain, dt);
      else if (src.level != null) {
        follower.readLevel(
          typeof src.level === 'function' ? src.level() : src.level,
          src.sensitivity * preset.gain
        );
      } else follower.readSilence();
      const voice = follower.step(
        dt,
        {
          sensitivity: src.sensitivity,
          threshold: src.threshold,
          attack: src.attack,
          release: src.release,
          idle: src.idle,
          driveGain: preset.driveGain * src.voiceSpeed,
          calm: src.calm,
          rate: preset.speed * speed,
          processing: src.state === 'processing',
          direction: typeof src.direction === 'function' ? src.direction() : (src.direction ?? 0)
        },
        // A normal pause takes one final sample before stopping the loop.
        // The reduced-motion illustration holds the simulation clock itself.
        prefersReducedMotion.current && paused !== false
      );
      untrack(() => src.onLevel?.(voice.level));

      const glow = glower.step(dt, src.emotionTint, follower.clock, size, still);
      const hit = still ? 0 : bounce.step(press, dt);
      let frame = leanFrame(
        (customFrame ?? preset.frame)(size, follower.t, voice, opts),
        voice.pan,
        size,
        inputs.lean,
        [left, right],
        hit
      );
      press = frame.contact?.press ?? 0;

      const strength = inputs.bend;
      if (strength > 0) {
        const p = pointer;
        const R = bendRadius(frame, size);
        const quiet = inputs.state === 'idle' || inputs.state === 'processing';
        const near =
          p.over && quiet && !still ? bendReach(Math.hypot(p.x - size / 2, p.y - size / 2) - R, R) : 0;
        bend += (near - bend) * (1 - Math.exp(-dt / 0.14));

        const follow = bend < 0.01 ? 1 : 1 - Math.exp(-dt / 0.05);
        bx += (p.x - bx) * follow;
        by += (p.y - by) * follow;
        if (bend > 0.002) frame = bendFrame(frame, size, { x: bx, y: by, amount: bend * strength });
      }

      const c = inputs.colors;
      const e = glow.amount;
      const base = c.accent;
      const hue = base
        ? {
            r: base.r + (glow.r - base.r) * e,
            g: base.g + (glow.g - base.g) * e,
            b: base.b + (glow.b - base.b) * e
          }
        : { r: glow.r, g: glow.g, b: glow.b };
      const colors = {
        ...c,
        accent: hue,
        saturation: c.saturation * (base ? 1 : e),
        angle: c.angle + c.spin * follower.clock
      };

      paintFrame(ctx, frame, dark, tint, frame.light || frame.tube ? glow : undefined, colors);
      // The bounding element can be a parent bind:this assigned in the
      // same mount. Wait for Svelte to finish binding it before the first read.
      if (measuredAt === -Infinity && reach)
        queueMicrotask(() => {
          if (canvas?.isConnected) measureRoom();
        });
      else untrack(measureRoom);
    },
    {
      intervalMs: 1000 / 62,
      resetAfterMount: true,
      redraw: () => {
        void geometry;
        void override;
        measuredAt = -Infinity;
        bounce = new EdgeBounce();
        press = bend = 0;
        bx = by = untrack(() => size / 2);
      }
    }
  );
  // Resolve the theme after the first sample, like the reference's host
  // observer. A size or speed change and a new substrate are distinct updates.
  $effect(() => {
    const next = mode() === 'dark';
    let live = true;
    // Coalesce the initial theme and bounding-box updates after binding.
    queueMicrotask(() => {
      if (live) dark = next;
    });
    return () => {
      live = false;
    };
  });
</script>

<canvas
  bind:this={canvas}
  role="img"
  data-voice-orb={type}
  data-state={status}
  aria-label={ariaLabel ?? LABELS[status]}
  style={`display:block;flex:none;width:${size + padL + padR}px;height:${size}px;margin-left:${-padL}px;margin-right:${-padR}px;${style}`}
  {...rest}
></canvas>
