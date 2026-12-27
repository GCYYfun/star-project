import { glassHue, shade } from './color.js';

/** A low, soft contact shadow stays on the floor while the body hops. */
export function glassShadow(
  ctx: CanvasRenderingContext2D,
  box: number,
  x: number,
  y: number,
  height: number
) {
  ctx.save();
  const distance = Math.max(0, -height) / 100;
  ctx.translate(x, y + box * 0.52);
  ctx.scale(box * (0.26 + distance * 0.12), box * 0.044);
  const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  shadow.addColorStop(0, 'rgba(32,61,72,0.11)');
  shadow.addColorStop(1, 'rgba(32,61,72,0)');
  ctx.globalAlpha = 1 / (1 + distance * 6);
  ctx.fillStyle = shadow;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

// Paint the lit edge inside the silhouette. Offsetting the highlights with
// the view keeps the reflection independent of the gaze and the face ink.
export function glassBody(
  ctx: CanvasRenderingContext2D,
  path: Path2D,
  color: string,
  cy: number,
  sy: number,
  cp: number,
  sp: number,
  depth: number
) {
  ctx.save();
  // Project the rounded thickness into the silhouette during a flip.
  const radius = depth / 50;
  ctx.transform(Math.hypot(cy, sy * radius), sy * sp * 0.36, 0, Math.hypot(cp, sp * radius), 0, 0);
  ctx.translate(-50, -50);
  ctx.clip(path);
  const base = ctx.createLinearGradient(28, 4, 67, 96);
  base.addColorStop(0, shade(color, 0.21));
  base.addColorStop(0.53, color);
  base.addColorStop(1, shade(color, -0.018));
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 100, 100);
  const hue = glassHue(color);
  function bloom(x: number, y: number, r: number, offset: number, lightness: number, opacity: number) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const tint = `${hue + offset},88%,${lightness}%`;
    g.addColorStop(0, `hsla(${tint},${opacity})`);
    g.addColorStop(1, `hsla(${tint},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 100, 100);
  }
  bloom(30 - 12 * sy, 19 + 8 * sp, 58, -39, 74, 0.9);
  bloom(79 - 11 * sy, 80 + 7 * sp, 56, 27, 55, 0.5);
  bloom(80 - 10 * sy, 28 + 8 * sp, 33, 0, 83, 0.34);
  function edge(width: number, paint: string | CanvasGradient) {
    ctx.strokeStyle = paint;
    ctx.lineWidth = width;
    ctx.stroke(path);
  }
  // Layer narrow bands in outline space, independent of the device pixel ratio.
  for (let i = 12; i > 0; i--)
    edge(i * 1.75, `hsla(${hue + 8},100%,85%,` + (0.006 + 0.26 * (1 - i / 13) ** 2) + ')');
  const light = ctx.createLinearGradient(22 - 13 * sy, 5, 73, 92 + 11 * sp);
  light.addColorStop(0, 'rgba(255,255,255,0.91)');
  light.addColorStop(0.36, 'rgba(246,255,255,0.40)');
  light.addColorStop(0.68, 'rgba(208,252,255,0.22)');
  light.addColorStop(0.89, 'rgba(215,255,255,0.76)');
  light.addColorStop(1, 'rgba(255,255,255,0.95)');
  for (let i = 10; i >= 3; i--) {
    ctx.globalAlpha = 0.6 * (1 - i / 11);
    edge(i, light);
  }
  ctx.globalAlpha = 1;
  edge(2.1, 'rgba(239,255,255,0.65)');
  edge(1.1, `hsla(${hue + 6},43%,53%,0.65)`);
  ctx.restore();
}
