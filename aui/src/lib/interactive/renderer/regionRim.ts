import { LIGHT_PALETTES, PALETTES, rimLumps, smooth } from '../../engines/distortion-waves/model.js';
import { tau, type Frame } from '../../internal/motion.svelte.js';

// Follow the rounded perimeter in CSS pixels. A conic gradient needs angular
// stops, but an angle-based clock would accelerate along the longer edges.
export function paintRim(ctx: CanvasRenderingContext2D, frame: Frame, light: boolean) {
  const { width, height, time } = frame;
  const x = width / 2;
  const y = height / 2;
  const r = Math.min(16, x, y);
  const perimeter = 2 * (width + height) + (tau - 8) * r;
  // Distortion waves' moving rim. Read the shared buffer within this draw.
  const lobes = rimLumps(time, width, height, r, 0.65);
  const blue = (light ? LIGHT_PALETTES : PALETTES).ocean.colors[1].join(' ');
  const ink = getComputedStyle(ctx.canvas).color;
  const gradient = ctx.createConicGradient(-Math.PI / 2, x, y);
  const circumference = 2 * (width + height);
  const stops = 96;
  for (let i = 0; i <= stops; i++) {
    const s = (circumference * i) / stops;
    let dx, dy;
    if (s < x) {
      dx = s;
      dy = -y;
    } else if (s < x + height) {
      dx = x;
      dy = s - x - y;
    } else if (s < 3 * x + height) {
      dx = width + height - s;
      dy = y;
    } else if (s < 3 * x + 2 * height) {
      dx = -x;
      dy = 3 * x + height + y - s;
    } else {
      dx = s - circumference;
      dy = -y;
    }
    const angle = Math.atan2(dx, -dy) / tau;
    const offset = i === stops ? 1 : angle < 0 ? 1 + angle : angle;
    const u = (i / stops - time / 6.4) * perimeter;
    let intensity = 0;
    for (let k = 0; k < lobes.length; k += 3) {
      const distance = u - lobes[k];
      const local = (distance - perimeter * Math.round(distance / perimeter)) / lobes[k + 1];
      intensity += lobes[k + 2] * Math.exp(-local * local);
    }
    const crest = smooth(0, 2.8, intensity);
    const mix = Math.round(24 + Math.sin((i / stops) * tau * 2 - time * 1.3) * 23);
    const strength = Math.round((light ? 19 : 23) + crest * (light ? 66 : 72));
    const hue = `color-mix(in srgb, ${ink}, rgb(${blue}) ${mix}%)`;
    gradient.addColorStop(offset, `color-mix(in srgb, ${hue} ${strength}%, transparent)`);
  }
  ctx.strokeStyle = gradient;
  ctx.beginPath();
  ctx.roundRect(0.6, 0.6, Math.max(0, width - 1.2), Math.max(0, height - 1.2), r);
  // Only the inside of the frame is painted. No DOM capture or lens
  // distortion, even when the drawing underneath is being dragged.
  for (const [thickness, opacity] of [
    [34, 0.025],
    [20, 0.045],
    [10, 0.08],
    [5, 0.13],
    [1.3, 1]
  ]) {
    ctx.globalAlpha = opacity;
    ctx.lineWidth = thickness;
    ctx.stroke();
  }
}
