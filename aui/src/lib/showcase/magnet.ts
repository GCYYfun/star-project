// A self-contained pointer simulation for the sample screen. No MagnetKit,
// model weights, calibration, native device bridge or network access.
export type Point = { x: number; y: number };
export const screenWidth = 320;
export const screenHeight = 432;
export const layout = [
  [22, 28, 120, 32],
  [230, 26, 34, 34],
  [270, 26, 34, 34],
  [26, 101, 50, 50],
  [26, 170, 211, 43],
  [26, 231, 257, 54],
  [26, 314, 213, 43]
] as const;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const radius = 8;
const maxTilt = Math.PI / 30;
const makePiece = ([left, top, w, h]: (typeof layout)[number]) => ({
  left,
  top,
  w,
  h,
  x: 0,
  y: 0,
  vx: 0,
  vy: 0,
  angle: 0,
  spin: 0
});
type Piece = ReturnType<typeof makePiece>;
function constrain(p: Piece) {
  // Use the rotated extents for the wall constraint. A rounded corner has
  // a smaller swept area than the corner of a square.
  const sin = Math.abs(Math.sin(p.angle));
  const cos = Math.cos(p.angle);
  const mx = (p.w / 2 - radius) * (cos - 1) + (p.h / 2 - radius) * sin;
  const my = (p.h / 2 - radius) * (cos - 1) + (p.w / 2 - radius) * sin;
  const x = clamp(p.x, mx - p.left, screenWidth - p.w - p.left - mx);
  const y = clamp(p.y, my - p.top, screenHeight - p.h - p.top - my);
  if (x !== p.x) {
    p.vx = 0;
    p.vy *= 0.994;
  }
  if (y !== p.y) {
    p.vy = 0;
    p.vx *= 0.994;
  }
  p.x = x;
  p.y = y;
}

// The contact point of a rounded rectangle lies on a face or on one
// of its four quarter-circles. Work in body coordinates to test the arc.
function corner(p: Piece, dx: number, dy: number) {
  const c = Math.cos(p.angle),
    s = Math.sin(p.angle);
  const x = (dx * c + dy * s < 0 ? -1 : 1) * (p.w / 2 - radius);
  const y = (dy * c - dx * s < 0 ? -1 : 1) * (p.h / 2 - radius);
  return { x: x * c - y * s, y: x * s + y * c };
}

function inArc(p: Piece, offset: Point, dx: number, dy: number) {
  const c = Math.cos(p.angle),
    s = Math.sin(p.angle);
  return (
    (offset.x * c + offset.y * s) * (dx * c + dy * s) >= 0 &&
    (offset.y * c - offset.x * s) * (dy * c - dx * s) >= 0
  );
}

// Project the two rounded rectangles onto each of their local axes. Resolve
// along the shallowest penetration so a tilted label can slide past an icon.
function separate(a: Piece, b: Piece) {
  const x = a.left + a.w / 2 + a.x - b.left - b.w / 2 - b.x;
  const y = a.top + a.h / 2 + a.y - b.top - b.h / 2 - b.y;
  if (Math.abs(x) > (a.w + b.w) * 0.5 + 16 || Math.abs(y) > (a.h + b.h) * 0.5 + 21) return;
  let depth = Infinity,
    nx = 0,
    ny = 0;
  for (const angle of [a.angle, b.angle]) {
    const cos = Math.cos(angle),
      sin = Math.sin(angle);
    const delta = a.angle - b.angle;
    const pc = Math.abs(Math.cos(delta)),
      ps = Math.abs(Math.sin(delta));
    const first = angle === a.angle ? a : b;
    const other = angle === a.angle ? b : a;
    const spanX = first.w * 0.5 + (other.w * 0.5 - radius) * pc + (other.h * 0.5 - radius) * ps + radius;
    const spanY = first.h * 0.5 + (other.h * 0.5 - radius) * pc + (other.w * 0.5 - radius) * ps + radius;
    const along = x * cos + y * sin,
      across = -x * sin + y * cos;
    const ox = spanX - Math.abs(along),
      oy = spanY - Math.abs(across);
    if (ox <= 0 || oy <= 0) return;
    if (ox < depth) {
      depth = ox;
      nx = cos * Math.sign(along);
      ny = sin * Math.sign(along);
    }
    if (oy < depth) {
      depth = oy;
      nx = -sin * Math.sign(across);
      ny = cos * Math.sign(across);
    }
  }
  // Separating the flat faces alone underestimates the gap between
  // two rounded corners. Project once more on their nearest diagonal.
  const u = corner(a, -x, -y);
  const v = corner(b, x + u.x, y + u.y);
  const w = corner(a, v.x - x, v.y - y);
  const ax = x + w.x - v.x,
    ay = y + w.y - v.y;
  const d = Math.hypot(ax, ay);
  if (d > 0 && inArc(a, w, -ax, -ay) && inArc(b, v, ax, ay)) {
    if (d >= 2 * radius) return;
    nx = ax / d;
    ny = ay / d;
    depth = 2 * radius - d;
  }
  const overlap = depth * 0.5;
  // The contacting face of a wide body aligns gradually under pressure.
  for (const p of [a, b]) {
    if (p.w > 2 * p.h) {
      p.angle *= 1 - Math.min(0.1, depth * 0.06);
      p.spin *= 0.96;
    }
  }
  a.x += overlap * nx;
  a.y += overlap * ny;
  b.x -= overlap * nx;
  b.y -= overlap * ny;
  const closing = ((a.vx - b.vx) * nx + (a.vy - b.vy) * ny) * 0.5;
  if (closing < 0) {
    a.vx -= closing * nx;
    a.vy -= closing * ny;
    b.vx += closing * nx;
    b.vy += closing * ny;
  }
}

// A pointer inside the preview stands for a magnet just outside its
// nearest edge. Use signed distances so an approach from outside the
// right edge stays on that side even near a corner.
function magnetAt({ x, y }: Point, energy: number, lag: number) {
  const left = x,
    right = screenWidth - x,
    top = y,
    bottom = screenHeight - y;
  const edge = Math.min(left, right, top, bottom);
  const nx = edge === left ? -1 : edge === right ? 1 : 0;
  const ny = nx ? 0 : edge === top ? -1 : 1;
  const gap = Math.hypot(x - clamp(x, 0, screenWidth), y - clamp(y, 0, screenHeight));
  return {
    x: nx === 0 ? x : nx < 0 ? -64 : screenWidth + 64,
    y: ny === 0 ? y : ny < 0 ? -64 : screenHeight + 64,
    nx,
    ny,
    // During a fast swipe let the pull turn towards the moving pole.
    // At rest the field points mostly out of the nearest screen edge.
    radial: 0.38 + 0.12 * Math.min(lag / 66, 1),
    pull: (energy * 10300) / (1 + (gap / 220) ** 2)
  };
}

function forceOn(p: Piece, magnet: ReturnType<typeof magnetAt>) {
  const fx = magnet.x - (p.left + p.w / 2 + p.x);
  const fy = magnet.y - (p.top + p.h / 2 + p.y);
  const c = Math.cos(p.angle),
    s = Math.sin(p.angle);
  const localX = fx * c + fy * s,
    localY = fy * c - fx * s;
  const u = clamp(localX, -p.w / 2, p.w / 2);
  const v = clamp(localY, -p.h / 2, p.h / 2);
  const armX = u * c - v * s,
    armY = u * s + v * c;
  // Use distance to the rounded surface, including a small loss for
  // off-axis approaches. Saturation avoids a snap at the glass edge.
  const r = Math.min(p.w, p.h) / 4;
  const distance =
    Math.hypot(
      Math.max(0, Math.abs(localX) - p.w / 2 + r),
      Math.max(0, Math.abs(localY) - p.h / 2 + r)
    ) -
    r +
    Math.min(13, Math.abs(magnet.nx ? fy : fx) * 0.08);
  const force = magnet.pull * Math.min(1, (153 / distance) ** 3);
  // Bias motion toward the edge to leave space between neighbouring
  // labels. Rotational inertia is that of a uniform rectangle.
  const length = Math.hypot(fx, fy);
  const ux = (magnet.radial * fx) / length + magnet.nx * (1 - magnet.radial);
  const uy = (magnet.radial * fy) / length + magnet.ny * (1 - magnet.radial);
  const pull = force / Math.hypot(ux, uy);
  const ax = pull * ux;
  const ay = pull * uy;
  return { ax, ay, turn: ((armX * ay - armY * ax) * 12) / (p.w * p.w + p.h * p.h) };
}

const zeroForce = { ax: 0, ay: 0, turn: 0 };

export function createMagnetDemo() {
  const pieces = layout.map(makePiece);
  let center: Point | null = null,
    energy = 0;
  function integrate(dt: number, input: Point | null) {
    // Smooth pointer motion separately from attack and release.
    const follow = 1 - Math.exp(-dt / 0.034);
    if (input) {
      if (!center) center = { ...input };
      else {
        center.x += (input.x - center.x) * follow;
        center.y += (input.y - center.y) * follow;
      }
      energy += (1 - energy) * (1 - Math.exp(-dt / 0.014));
    } else {
      energy *= Math.exp(-dt / 0.048);
      if (energy < 0.002) center = null;
    }
    const lag = center && input ? Math.hypot(input.x - center.x, input.y - center.y) : 0;
    const magnet = center ? magnetAt(center, energy, lag) : null;
    for (const p of pieces) {
      const { ax, ay, turn } = magnet ? forceOn(p, magnet) : zeroForce;
      // A reversal stretches the tether across its anchor. Without
      // extra restoring force the text trails behind during a fast drag.
      const k = !input ? 153 : ax * p.x + ay * p.y < 0 ? 105 : 61,
        friction = input ? 11 : 22;
      p.vx += (ax - p.x * k - p.vx * friction) * dt;
      p.vy += (ay - p.y * k - p.vy * friction) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.spin += (turn - p.angle * 136 - p.spin * 21.24) * dt;
      p.angle += p.spin * dt;
      if (Math.abs(p.angle) > maxTilt) {
        p.angle = Math.sign(p.angle) * maxTilt;
        p.spin = 0;
      }
      constrain(p);
    }
    for (let n = 0; n < 4; n++) {
      for (let i = 1; i < pieces.length; i++) for (let j = 0; j < i; j++) separate(pieces[i], pieces[j]);
      pieces.forEach(constrain);
    }
  }
  function step(delta: number, point: Point | null) {
    const seconds = Math.min(0.064, Math.max(0, delta));
    const steps = Math.max(1, Math.ceil(seconds / 0.006));
    for (let i = 0; i < steps; i++) integrate(seconds / steps, point);
    if (!point)
      for (const p of pieces) {
        if (Math.abs(p.x) + Math.abs(p.y) + Math.abs(p.vx) * 0.08 + Math.abs(p.vy) * 0.08 < 0.045) {
          p.x = p.y = p.vx = p.vy = p.angle = p.spin = 0;
        }
      }
    return pieces;
  }
  return { step };
}
