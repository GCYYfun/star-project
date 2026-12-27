<script lang="ts">
  import { getContext, untrack } from 'svelte';
  import { on } from 'svelte/events';
  import type { BotAvatarProps, BotAvatarShading } from './engines/bot-avatars/types.js';
  import { botAvatarPresets, stateLabels } from './engines/bot-avatars/presets.js';
  import { SHAPE_PARTS, SHAPE_PATHS } from './engines/bot-avatars/shapes.js';
  import { autoInk, richer, shade } from './engines/bot-avatars/color.js';
  import { Sim, restPose } from './engines/bot-avatars/engine.js';
  import {
    draw,
    avatarScene,
    type AvatarScene,
    LIGHT_DEFAULTS,
    OVERSCAN,
    RISE,
    type DrawConfig
  } from './engines/bot-avatars/draw.js';
  import { bakesPending, type FurStyle } from './engines/bot-avatars/plastic.js';
  import { awaitMaterial, prepareMaterial } from './internal/avatarMaterial.js';
  import { motion, clamp, stopped, length } from './internal/motion.svelte.js';
  import { appearance } from './internal/environment.svelte.js';

  let {
    type = 'clover',
    path,
    face,
    state: status = 'default',
    size = 64,
    color,
    ink,
    brightness: brightnessProp,
    saturation: saturationProp,
    speed = 1,
    paused,
    seed,
    shading = 'fabric',
    hat = 'none',
    glasses = 'none',
    headphones = false,
    bowTie = false,
    accessoryColor = '#27272b',
    shadow,
    highlight,
    depth = 0.65,
    roundness = 1,
    furLength = 1,
    furDensity = 1.6,
    furFuzz = 0.9,
    furClumps = 0.4,
    furCurl = 0.7,
    furGravity = 0.9,
    light,
    rim,
    spread,
    backLight,
    lightFront,
    shine,
    sheen,
    backSoftness,
    pose: heldPose,
    interactive = true,
    turn = 1,
    theme = 'auto',
    whirl = 0,
    whirlSize = 1,
    whirlWidth = 1,
    whirlLength = 1,
    whirlTilt = 1,
    jumpHeight = 26,
    jumpTime = 0.68,
    jumpStretch = 1,
    jumpSpin = 1,
    jumpLean = 6,
    jumpEvery = 8,
    jumpLand = 0,
    jumpSquash = 1.15,
    jumpSquashTime = 0.37,
    jumpSquashEase = 'pulse',
    jumpGroundTime = 0.11,
    jumpGroundEase = 'pulse',
    jumpRiseTime = 0.33,
    jumpRiseEase = 'pulse',
    jumpClickSquashTime = 0.24,

    style = '',
    'aria-label': label,
    ...rest
  }: BotAvatarProps = $props();

  const scene = getContext<AvatarScene | undefined>(avatarScene);
  let canvas: HTMLCanvasElement;
  const mode = appearance(
    () => canvas,
    () => theme
  );
  const id = $props.id();
  function hashSeed(id: string): number {
    let h = 2166136261;
    for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
    return ((h >>> 0) % 1000) / 1000;
  }

  const seedValue = $derived(clamp(seed ?? hashSeed(id)));
  const sim = $derived(
    new Sim(
      seedValue,
      untrack(() => status)
    )
  );
  const config = $derived.by((): DrawConfig => {
    const preset = botAvatarPresets[type] ?? botAvatarPresets.clover;
    const faceKind = face ?? preset.face;
    const picked = color ?? preset.color;
    /* the type's own brightness and saturation where the props leave them out */
    const brightness = brightnessProp ?? preset.brightness ?? 1;
    const saturation = saturationProp ?? preset.saturation ?? 1.5;
    /* past 1.5 the colour itself is as saturated as it goes for most of the
     palette: the rest deepens it and makes the light keep more of it */
    const vivid = clamp(saturation, 1.5, 2.5) - 1.5;
    const body = richer(
      brightness === 1 && saturation === 1
        ? picked
        : shade(
            picked,
            (Math.min(2, Math.max(0, brightness)) - 1) * 0.35,
            (Math.min(1.5, Math.max(0, saturation)) - 1) * 0.5
          ),
      vivid
    );
    const inkColor = ink ?? autoInk(body);

    const shadingMode: BotAvatarShading =
      shading === true ? 'crisp' : shading === false ? 'flat' : shading;
    /* A custom outline replaces the type's (and its thin parts); the material
     caches are keyed by the outline itself, so two avatars with the same
     path share one bake and a changed path never reuses the old one. */
    const customPath = typeof path === 'string' && path.trim() ? path.trim() : null;
    const outlineKey = customPath ? `path:${customPath}:${customPath.length}` : type;
    /* the light a material looks its best in, where a prop leaves it */
    const lit = LIGHT_DEFAULTS[shadingMode === 'fabric' ? 'fabric' : 'other'];
    /* the pile's style, rounded so a slider does not bake a pile per pixel */
    const q = (v: number, lo: number, hi: number) => Math.round(clamp(v, lo, hi) * 20) / 20;
    const fur: FurStyle = {
      length: q(furLength, 0.3, 2.5),
      density: q(furDensity, 0.3, 2),
      fuzz: q(furFuzz, 0, 1),
      clumps: q(furClumps, 0, 1),
      curl: q(furCurl, 0, 1),
      gravity: q(furGravity, 0, 1)
    };

    return {
      path: new Path2D(customPath ?? SHAPE_PATHS[type] ?? SHAPE_PATHS.clover),
      face: faceKind,
      faceX: preset.faceX,
      faceY: preset.faceY,
      faceScale: preset.faceScale,
      color: body,
      ink: inkColor,
      shading: shadingMode,
      shadow: clamp(shadow ?? lit.shadow, 0, 2),
      highlight: clamp(highlight ?? lit.highlight, 0, 2),
      depth: clamp(depth, 0.2, 2),
      roundness: clamp(roundness, 0, 1),
      fur: fur,
      vivid,
      backLight,
      lightFront,
      shine,
      sheen,
      backSoftness,
      light: light ?? lit.light,
      rim: clamp(rim ?? lit.rim, 0, 2),
      spread: clamp(spread ?? lit.spread, 0.4, 2.5),
      typeKey: outlineKey,

      whirl: {
        strength: clamp(whirl, 0, 2),
        size: clamp(whirlSize, 0.6, 1.6),
        width: clamp(whirlWidth, 0.4, 2),
        length: clamp(whirlLength, 0.4, 1.6),
        tilt: clamp(whirlTilt, 0.5, 1.8)
      },
      parts: !customPath
        ? SHAPE_PARTS[type]
            ?.split(/(?=M)/)
            .filter((p) => p.trim())
            .map((p) => new Path2D(p))
        : undefined,
      wear: { hat, glasses, headphones, bowTie, color: accessoryColor, fabric: shadingMode === 'fabric' }
    };
  });
  const jump = $derived({
    height: jumpHeight,
    time: Math.max(0.2, jumpTime),
    stretch: jumpStretch,
    spin: Math.max(0, Math.round(jumpSpin)),
    lean: jumpLean,
    every: jumpEvery,
    land: jumpLand,
    squash: jumpSquash,
    squashTime: Math.max(0.05, jumpSquashTime),
    squashEase: jumpSquashEase,
    groundTime: Math.max(0, jumpGroundTime),
    groundEase: jumpGroundEase,
    riseTime: Math.max(0.05, jumpRiseTime),
    riseEase: jumpRiseEase,
    clickSquashTime: Math.max(0.05, jumpClickSquashTime)
  });

  const poseOverride = $derived(heldPose);
  const tracking = $derived(interactive && !poseOverride && !stopped(paused) && speed > 0);
  $effect(() => {
    if (!tracking) return;
    const current = sim;
    const move = on(
      document,
      'pointermove',
      (event) => {
        pointer = { x: event.clientX, y: event.clientY };
      },
      { passive: true }
    );
    const clear = () => {
      pointer = undefined;
    };
    const leave = on(document, 'pointerleave', clear);
    const blur = on(window, 'blur', clear);
    const click = on(canvas, 'click', () => current.poke());
    return () => {
      move();
      leave();
      blur();
      clear();
      click();
      current.setPointer(0, 0, 0);
    };
  });

  let pointer: { x: number; y: number } | undefined;
  const material = $derived(shading === 'fabric' || shading === 'plastic');
  const appearanceKey = $derived([shading, type, path, size].join('|'));
  let shown = $state(untrack(() => !material));
  const resting = $derived(restPose(status));
  let lastAnimated: Sim | undefined;
  let holding = false;
  let previous: string | undefined;
  function paint(still: boolean, delta = 0) {
    const width = canvas?.clientWidth;
    if (!width) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const side = Math.round(width * dpr);
    if (canvas.width !== side) canvas.width = side;
    if (canvas.height !== side) canvas.height = side;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const pose = heldPose
      ? {
          ...resting,
          yaw: heldPose.yaw ?? 0,
          pitch: heldPose.pitch ?? resting.pitch,
          roll: heldPose.roll ?? resting.roll
        }
      : !still || lastAnimated === sim
        ? sim.pose
        : resting;

    const frame = scene?.pose(pose, delta, still) ?? pose;
    draw(ctx, width / OVERSCAN, frame, {
      ...config,
      scene,
      dpr,
      theme: mode(),
      still: still || !!heldPose
    });
  }
  $effect(() => {
    const key = appearanceKey;
    const changed = previous !== undefined && previous !== key;
    previous = key;
    const still = stopped(paused) || heldPose || speed <= 0;
    if (!material || still) {
      shown = true;
      return;
    }
    return untrack(() => {
      if (!shown) {
        // The first successful draw fills the material cache. Draw once
        // with that material in place before starting the opacity ramp.
        return awaitMaterial(
          () => paint(false),
          () => {
            shown = true;
            paint(false);
          }
        );
      }
      if (!changed) return;
      prepareMaterial(
        config,
        (typeof size === 'number' ? size : 64) * Math.min(2, devicePixelRatio || 1)
      );
      if (!bakesPending()) return;
      holding = true;
      const cancel = awaitMaterial(
        () => {},
        () => {
          holding = false;
          paint(false);
        }
      );
      return () => {
        cancel();
        holding = false;
      };
    });
  });
  /** Repaint at the current pose without advancing the motion clock.
   * Useful when changing a whole row of avatars in one pointer event. */
  export function redraw() {
    if (!canvas || !shown || holding) return;
    const still = stopped(paused) || speed <= 0;
    if (status !== sim.state) lastAnimated = undefined;
    sim.setState(status, still && status !== sim.state);
    paint(still);
  }

  let initial = true;
  motion(
    () => canvas,
    () => ({ paused, speed }),
    (_, { delta, paused: still }) => {
      if (initial) {
        initial = false;
        // The simulation's first tick is the first display frame. Loading
        // starts with its initial pose, independently of elapsed time.
        if (!still && !heldPose && material && !shown) return;
      }
      sim.setTurn(clamp(turn, 0, 2));
      sim.setJump(jump);
      // Preserve a paused animation frame until the host chooses a new state.
      // A state change without a simulation step needs the preset's rest pose.
      if (status !== sim.state) lastAnimated = undefined;
      sim.setState(status, still && status !== sim.state);
      if (!still && !heldPose) {
        if (pointer && interactive) {
          // Re-evaluate the gaze while the avatar moves under a stationary cursor.
          const r = canvas.getBoundingClientRect();
          const box = r.width / OVERSCAN || 1;
          const x = (pointer.x - (r.left + r.width / 2)) / box;
          const y = (pointer.y - (r.top + r.height / 2 + RISE * box)) / box;
          const d = Math.hypot(x, y);
          sim.setPointer(x / Math.max(1, d), y / Math.max(1, d), clamp((3 - d) / 2));
        } else sim.setPointer(0, 0, 0);
        sim.update(delta);
        lastAnimated = sim;
      }
      if (shown && !holding) paint(still, delta);
      return !heldPose;
    },
    {
      resetAfterMount: true,
      maxDelta: 0.1,
      redraw: () => {
        if (poseOverride) {
          void config;
          void status;
          void mode();
        }
      }
    }
  );
  const side = (OVERSCAN - 1) / 2;
  const dim = (factor: number) => 'calc(' + length(size) + ' * ' + factor + ')';
  const layout = $derived(
    'width:' +
      dim(OVERSCAN) +
      ';height:' +
      dim(OVERSCAN) +
      ';margin:' +
      dim(-side - RISE) +
      ' ' +
      dim(-side) +
      ' ' +
      dim(-side + RISE) +
      ';'
  );
</script>

<canvas
  bind:this={canvas}
  role="img"
  data-bot-avatar={type}
  data-shading={shading}
  data-face={face ?? botAvatarPresets[type]?.face}
  data-state={status}
  aria-label={label ?? botAvatarPresets[type].label + ' bot, ' + stateLabels[status]}
  style={layout + 'opacity:' + (shown ? 1 : 0) + ';' + style}
  {...rest}
></canvas>

<style>
  canvas {
    display: inline-block;
    vertical-align: middle;
    flex: none;
    transition: opacity 0.3s ease-out;
  }
  @media (prefers-reduced-motion: reduce) {
    canvas {
      transition: none;
    }
  }
</style>
