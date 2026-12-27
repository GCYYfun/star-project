import type { XingLingMotif } from '../../XingLingAvatar.svelte';
import type { XingLingState } from '../../internal/avatarControls.js';
import { glassHue } from './color.js';
import type { AvatarScene } from './draw.js';
import type { Pose } from './engine.js';

const tau = 2 * Math.PI;
const { cos, sin } = Math;
const activities = ['thinking', 'tool', 'waiting', 'listening', 'speaking', 'streaming'] as const;
type Activity = (typeof activities)[number];
type Weights = Record<Activity, number>;
type Context = CanvasRenderingContext2D;

function palette(color: string, dark: boolean) {
  const hue = glassHue(color);
  const secondary = hue > 210 && hue < 310 ? hue - 28 : hue + 24;
  return {
    rim: `hsl(${hue + 6} ${dark ? 82 : 62}% ${dark ? 76 : 51}%)`,
    light: `hsl(${hue - 12} 95% 92%)`,
    accent: `hsl(${secondary} 80% ${dark ? 76 : 62}%)`,
    shadow: `hsl(${hue + 12} 72% 34%)`
  };
}
type Ink = ReturnType<typeof palette>;

// One phase for all accessories. Accelerating into a tool call never skips
// part of the orbit, even when it follows a long wait for permission.
export function createXingLingScene(
  state: () => XingLingState,
  motif: () => XingLingMotif,
  size: () => number
): AvatarScene {
  let current: XingLingState | undefined;
  const w: Weights = { thinking: 0, tool: 0, waiting: 0, listening: 0, speaking: 0, streaming: 0 };
  let t = 0;
  let phase = 0.32;
  let ink: Ink;
  let previousColor: string | undefined;
  let previousTheme: string | undefined;

  return {
    pose(base, delta, still) {
      const next = state();
      const snap = !current || (still && current !== next);
      const amount = snap ? 1 : -Math.expm1(-delta * 15);
      for (const id of activities) {
        w[id] += (Number(id === next) - w[id]) * amount;
        // Only discard outgoing cues. At low speed an incoming cue can
        // advance by less than one percent per frame on a high refresh display.
        if (id !== next && w[id] < 0.001) w[id] = 0;
      }
      current = next;
      t += delta;
      const speed =
        1 +
        1.3 * w.tool +
        0.28 * w.thinking +
        0.52 * w.streaming -
        0.87 * w.waiting -
        0.42 * w.listening +
        0.35 * w.speaking;
      phase += (delta * (next === 'sleeping' ? 0.28 : speed) * tau) / 4.4;
      return expression(base, t, w);
    },

    paint(ctx, front, cfg) {
      const ornament = motif();
      if (cfg.color !== previousColor || cfg.theme !== previousTheme) {
        ink = palette(cfg.color, cfg.theme === 'dark');
        previousColor = cfg.color;
        previousTheme = cfg.theme;
      }
      // Keep thin lines visible at Chat sizes without enlarging the body.
      const unit = Math.max(1, Math.min(2, 72 / size()));
      ctx.save();
      const voice = w.listening + w.speaking;
      const paired = ornament === 'entangled';
      const orbit = paired || ornament === 'halo';
      // Pull the orbit in while the sound waves need the sides of the frame.
      ctx.save();
      const marked = w.thinking + w.waiting + w.streaming;
      const compact = paired || ornament === 'quantum' ? marked : 0;
      ctx.scale(1 - 0.25 * voice - 0.08 * compact, 1 - 0.16 * compact);
      ctx.globalAlpha = 1 - 0.78 * voice - 0.32 * compact;
      if (orbit) {
        const tilt = paired ? 0.53 + 0.1 * sin(phase * 0.65) : -0.23 + 0.09 * sin(phase * 0.48);
        const radius = paired ? 23 + 12 * w.tool : 22 + 2.2 * sin(phase * 0.72) + 29 * w.tool;
        ring(ctx, front, ink, unit, tilt, phase, radius, w.tool, paired);
        if (paired)
          ring(ctx, front, ink, unit, -tilt, Math.PI - phase + 0.6, radius, w.tool, true, true);
      } else if (!front && ornament === 'quantum') {
        sparks(ctx, phase, ink, unit);
      } else if (!front && ornament === 'superposition') {
        echoes(ctx, cfg.path, phase, ink, unit);
      }
      ctx.restore();
      if (front) feedback(ctx, t, w, ink, unit, orbit || ornament === 'quantum');
      ctx.restore();
    }
  };
}

// Keep the rig's blink and click impulse. The eyes lead a turn and the
// body follows more slowly. Never write the added offsets back into Sim.
function expression(base: Pose, t: number, w: Weights): Pose {
  const { thinking, tool, waiting, listening, speaking, streaming } = w;
  const focus = thinking + tool + waiting + listening + speaking + streaming;
  if (!focus) return base;
  const scan = Math.sin(t * 4);
  const beat = syllable(t);
  const p = { ...base };
  p.yaw =
    base.yaw * (1 - 0.65 * focus) + thinking * (0.16 + 0.08 * sin(2.6 * t)) + 0.12 * scan * streaming;
  p.pitch = base.pitch * (1 - 0.65 * focus) + thinking * 0.12 - tool * 0.1 + listening * 0.08;
  p.roll +=
    thinking * (-0.13 + 0.05 * cos(t * 2)) +
    waiting * (0.19 + 0.025 * sin(2 * t)) +
    tool * 0.085 * sin(7 * t) -
    listening * 0.1 +
    speaking * 0.045 * sin(5 * t);
  p.y +=
    thinking * (-4 + 2 * sin(3 * t)) +
    tool * (1.6 * cos(9 * t)) -
    listening * 2 -
    speaking * (1 + beat * 3.5) +
    streaming * 1.5 * sin(6 * t);
  p.lookX =
    base.lookX * (1 - 0.8 * focus) +
    thinking * 3 +
    tool * 2.4 * sin(7 * t) +
    streaming * 3.5 * sin(4 * t + 0.45);
  p.lookY = base.lookY * (1 - 0.8 * focus) - thinking * 5 + tool * 3 + streaming * 2 - waiting;
  p.eyeOpen *= 1 - tool * 0.09;
  const pulse = speaking * 0.055 * beat + listening * (0.02 + 0.012 * sin(4 * t));
  p.sy *= 1 + pulse;
  p.sx *= 1 - pulse * 0.38;
  return p;
}

function syllable(t: number) {
  return (0.5 + 0.5 * sin(14 * t)) * (0.68 + 0.32 * sin(5 * t + 1));
}

function pearl(ctx: Context, x: number, y: number, radius: number, color: string) {
  const glow = ctx.createRadialGradient(x, y, 0, x, y, radius * 2.3);
  glow.addColorStop(0, '#fff');
  glow.addColorStop(0.26, '#fff');
  glow.addColorStop(0.42, color);
  glow.addColorStop(0.45, color.replace(')', ' / 0.34)'));
  glow.addColorStop(1, color.replace(')', ' / 0)'));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, radius * 2.3, 0, tau);
  ctx.fill();
}

// Split each ellipse at the two points where its depth changes sign.
// The far beads, their tails and the far arc are occluded by the same body.
function ring(
  ctx: Context,
  front: boolean,
  ink: Ink,
  unit: number,
  tilt: number,
  phase: number,
  ry: number,
  tool: number,
  paired: boolean,
  reverse = false
) {
  const rx = paired ? 61 : 63 - 7 * tool;
  const start = front ? 0 : Math.PI;
  const color = reverse ? ink.accent : ink.rim;
  const opacity = ctx.globalAlpha;
  ctx.save();
  ctx.rotate(tilt);
  const wire = ctx.createLinearGradient(-rx, 0, rx, 0);
  wire.addColorStop(0, color);
  wire.addColorStop(0.5, front ? ink.light : ink.accent);
  wire.addColorStop(1, color);
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, start, start + Math.PI);
  ctx.globalAlpha = opacity * (1 - 0.6 * tool) * (front ? 0.12 : 0.06);
  ctx.lineWidth = (paired ? 3.4 : 5) * unit;
  ctx.strokeStyle = front ? ink.shadow : color;
  ctx.stroke();
  ctx.globalAlpha = opacity * (1 - 0.72 * tool) * (front ? 0.96 : 0.72);
  ctx.lineWidth = (paired ? 1.18 : 1.85) * unit;
  ctx.strokeStyle = wire;
  ctx.stroke();

  const count = paired ? 1 : 2;
  for (let i = 0; i < count; i++) {
    const angle = phase + i * Math.PI;
    const direction = reverse ? -1 : 1;
    const radius = (paired ? 3.2 : i ? 2.6 : 4) * Math.sqrt(unit);
    // Clip the highlight to this half, including when the head crosses an end.
    ctx.save();
    ctx.beginPath();
    ctx.rect(-75, front ? 0 : -60, 150, 60);
    ctx.clip();
    const tail = angle - direction * (0.82 + 0.93 * tool);
    const tipX = rx * cos(angle);
    const tipY = ry * sin(angle);
    const streak = ctx.createLinearGradient(rx * cos(tail), ry * sin(tail), tipX, tipY);
    streak.addColorStop(0, color.replace(')', ' / 0)'));
    streak.addColorStop(0.66, color);
    streak.addColorStop(1, front ? ink.light : color);
    ctx.strokeStyle = streak;
    ctx.lineWidth = radius * (0.68 + 0.26 * tool);
    ctx.globalAlpha = opacity;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, tail, angle, reverse);
    ctx.stroke();
    ctx.restore();
    const near = sin(angle) >= 0;
    if (near === front) {
      ctx.globalAlpha = opacity;
      pearl(ctx, tipX, tipY, radius, color);
    }
  }
  ctx.restore();
}

function sparks(ctx: Context, phase: number, ink: Ink, unit: number) {
  const opacity = ctx.globalAlpha;
  for (let i = 0; i < 3; i++) {
    const angle = 0.82 * phase + (i * tau) / 3 + 0.13 * sin(phase * 2 + i);
    const r = 54 + 3 * sin(phase * 1.7 + i);
    const color = i === 1 ? ink.accent : ink.rim;
    for (let j = 4; j >= 0; j--) {
      const a = angle - j * 0.16;
      ctx.globalAlpha = opacity * (1 - j * 0.2);
      const size = j === 0 ? 3.8 + sin(phase * 3 + i) : 2.3 - j * 0.39;
      pearl(ctx, r * cos(a), r * sin(a), size * Math.sqrt(unit), color);
    }
  }
}

function echoes(ctx: Context, path: Path2D, phase: number, ink: Ink, unit: number) {
  const split = 0.5 + 0.5 * sin(phase * 1.4);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * (6 + 15 * split), side * 6 * cos(phase * 1.4));
    ctx.rotate(side * (split - 0.5) * 0.38);
    ctx.scale(0.92, 0.92);
    ctx.translate(-50, -50);
    ctx.fillStyle = ctx.strokeStyle = side < 0 ? ink.rim : ink.accent;
    ctx.lineWidth = 1.35 * unit;
    ctx.globalAlpha *= 0.64;
    ctx.stroke(path);
    ctx.globalAlpha *= 0.34;
    ctx.fill(path);
    ctx.restore();
  }
}

// Activity cues stay outside the face and remain legible on an unadorned star.
function feedback(ctx: Context, t: number, w: Weights, ink: Ink, unit: number, orbit: boolean) {
  const scale = Math.sqrt(unit);
  ctx.strokeStyle = ink.rim;
  ctx.lineWidth = 3 * scale;
  if (w.thinking > 0) {
    for (let i = 0; i < 3; i++) {
      const lift = 0.5 + 0.5 * cos(t * 5 - i * 1.9);
      ctx.globalAlpha = w.thinking * (0.56 + 0.44 * lift);
      pearl(ctx, 21 + 12 * i, -47 + 4 * i - 6 * lift, (2.35 + 1.6 * lift) * scale, ink.rim);
    }
  }
  if (!orbit && w.tool > 0) {
    ctx.globalAlpha = w.tool;
    for (let i = 0; i < 2; i++) {
      const angle = i * Math.PI + 4.4 * t - 0.25;
      ctx.beginPath();
      ctx.arc(0, 0, 53, angle - 1.16, angle);
      ctx.stroke();
      pearl(ctx, 53 * cos(angle), 53 * sin(angle), 3.7 * scale, ink.rim);
    }
  }
  if (w.waiting > 0) {
    const lift = 2 * sin(t * 2.4);
    ctx.globalAlpha = w.waiting * (0.88 + 0.12 * sin(t * 2.4));
    ctx.lineWidth = 4 * scale;
    ctx.beginPath();
    ctx.moveTo(21, -45 - lift);
    ctx.lineTo(24, -55 - lift);
    ctx.moveTo(31, -39 - lift);
    ctx.lineTo(39, -46 - lift);
    ctx.stroke();
  }
  if (w.streaming > 0) {
    for (let i = 0; i < 3; i++) {
      const progress = 0.5 + 0.5 * sin(t * 5 - i * 1.6);
      ctx.globalAlpha = w.streaming * (0.6 + 0.4 * progress);
      ctx.beginPath();
      ctx.moveTo(35 - 4 * i, 32 + i * 7);
      ctx.lineTo(45 - 4 * i + progress * 12, 32 + i * 7);
      ctx.stroke();
    }
  }
  if (w.listening + w.speaking > 0) {
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.scale(side, 1);
      for (let i = 0; i < 2 && w.listening > 0; i++) {
        const sweep = (t * 0.85 + i / 2) % 1;
        ctx.globalAlpha = w.listening * (0.28 + 0.72 * sin(Math.PI * sweep));
        ctx.beginPath();
        ctx.arc(24 + (1 - sweep) * 16, 0, 26, -0.61, 0.61);
        ctx.stroke();
      }
      for (let i = 0; i < 3 && w.speaking > 0; i++) {
        ctx.globalAlpha = w.speaking;
        ctx.lineWidth = 3.6 * scale;
        const h = (i === 1 ? 9 : 3.5) + 8 * syllable(t - i * 0.093);
        ctx.beginPath();
        ctx.moveTo(51 + 8 * i, -h);
        ctx.lineTo(51 + 8 * i, h);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}
