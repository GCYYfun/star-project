import * as T from 'three';
import { clamp, type Point } from '../world.svelte';
import { Shapes, random, tau, type V } from './shapes';

const bell = (n: number) => Math.exp(-n * n);
const rise = (x: number, z: number, cx: number, cz: number, r: number) =>
  bell((x - cx) / r) * bell((z - cz) / r);
export const DECK = 0.77;

/** An elevation field shared by the mesh, actors, selection rings and camera. */
export function height(x: number, z: number) {
  if (z < -18) return DECK + rise(x, z, 0, -25, 4) * 1.04;
  if (z < -14) return DECK;
  const land =
    0.17 * Math.sin(x * 0.44) * Math.cos(z * 0.39) +
    1.97 * rise(x, z, -11, -5, 5.3) +
    1.38 * rise(x, z, 10, -7, 5.1) +
    0.77 * rise(x, z, -16, 4, 5.3) +
    0.6 * rise(x, z, 14, 5, 4);
  const shore = clamp((z + 14) / 3) * clamp((14 - z) / 4);
  return DECK + land * shore;
}

const paths = [
  [0, 14, 0, -12],
  [0, 3, -10, -4],
  [0, 1, 9, -7],
  [-10, -4, -13, 2],
  [-13, 2, -6, 6],
  [-6, 6, 0, 7.5],
  [0, 7, 5, 8],
  [5, 8, 11, 6],
  [11, 6, 14, -2],
  [14, -2, 9, -7],
  [0, 3, 6, 2],
  [6, 2, 11, 6],
  [0, -18, 0, -24],
  [0, -24, 4, -23]
].map(([x, z, u, v]) => ({ x, z, dx: u - x, dz: v - z, length2: (u - x) ** 2 + (v - z) ** 2 }));

function trail(x: number, z: number) {
  let shortest = Infinity;
  for (const segment of paths) {
    const a = x - segment.x,
      b = z - segment.z;
    const t = clamp((a * segment.dx + b * segment.dz) / segment.length2);
    const dist = (a - t * segment.dx) ** 2 + (b - t * segment.dz) ** 2;
    shortest = Math.min(shortest, dist);
  }
  return Math.min(Math.sqrt(shortest), Math.hypot(x, z - 3) - 1.2);
}

function shade(x: number, z: number, edge: number, n: number) {
  const d = trail(x, z) + n * 0.22;
  const patch = Math.sin(x * 0.73 + z * 0.14) + Math.cos(z * 0.92 + x * 0.1) + n;
  if (d < 0.78) return patch > 1 ? 0xe9bd7e : 0xdfb573;
  if (d < 1.04 || edge > 0.978) return 0xbac35f;
  if (patch < -0.45) return 0x7db259;
  if (patch < 0.58) return 0x8cbd55;
  if (patch < 1.43) return 0x9dc655;
  return 0xb1ce5f;
}

export const landmasses = [
  { z: 0, rx: 22.45, rz: 15.38 },
  { z: -24, rx: 7.32, rz: 6.25 }
];
export function land(parent: T.Object3D) {
  const rng = random(707);
  const grass = new Shapes(),
    coast = new Shapes();
  const surfaces: T.Mesh[] = [];
  for (const island of landmasses) {
    const ground = new Shapes();
    const segments = island.z ? 76 : 176;
    const rings = island.z ? 16 : 41;
    let inner: V[] = [];
    for (let ring = 0; ring <= rings; ring++) {
      const f = ring / rings;
      const outer: V[] = [];
      for (let i = 0; i < segments; i++) {
        const theta = (tau * (i + rng() * 0.24)) / segments;
        const irregular = 0.012 * Math.sin(7 * theta) + 0.009 * Math.cos(15 * theta);
        const r =
          f * (1 + f ** 5 * irregular) + (ring && ring < rings ? ((rng() - 0.5) * 0.46) / rings : 0);
        const x = island.rx * r * Math.cos(theta),
          z = island.z + island.rz * r * Math.sin(theta);
        outer.push([x, height(x, z), z]);
      }
      if (ring) {
        for (let i = 0; i < segments; i++) {
          const j = (i + 1) % segments;
          const a = inner[i],
            b = inner[j],
            c = outer[j],
            d = outer[i];
          const x = (a[0] + c[0]) / 2,
            z = (a[2] + c[2]) / 2;
          ground.triangle(a, c, d, shade(x, z, f, rng()));
          if (ring > 1) ground.triangle(a, b, c, shade(x, z, f, rng()));
        }
      }
      inner = outer;
    }
    surfaces.push(ground.finish(parent, { shadow: false }));
    for (let i = 0; i < segments; i++) {
      const a = inner[i],
        b = inner[(i + 1) % segments];
      const ledge = (p: V, y: number, r: number): V => [p[0] * r, y, island.z + (p[2] - island.z) * r];
      // Horizontal strata follow the same irregular coast. No alpha seams at the waterline.
      const a1 = ledge(a, a[1] - 0.18, 1.008),
        b1 = ledge(b, b[1] - 0.18, 1.008);
      const a2 = ledge(a, 0.13, 1.02),
        b2 = ledge(b, 0.13, 1.02);
      coast.quad(a, b, b1, a1, 0x788e48);
      coast.quad(a1, b1, b2, a2, rng() < 0.5 ? 0xb88659 : 0xb27f55);
      coast.quad(a2, b2, ledge(b, -0.13, 1.075), ledge(a, -0.13, 1.075), 0xf4d598);
      if (rng() < 0.22 && Math.abs(a[0]) > 2.2) {
        const t = 0.22 + rng() * 0.7;
        coast.rock(ledge(a, 0.08, 1.045), [t * 1.6, t, t * 1.2], 0x727f83, [0.4, rng() * 4, 0.16]);
      }
    }
    for (let k = 0; k < (island.z ? 430 : 2800); k++) {
      const t = tau * rng(),
        f = Math.sqrt(rng()) * 0.99;
      const x = f * island.rx * Math.cos(t),
        z = island.z + f * island.rz * Math.sin(t),
        y = height(x, z) - 0.025;
      if (trail(x, z) < 1.01) {
        if (rng() < 0.12) grass.rock([x, y, z], [0.16, 0.085, 0.11], 0xf2ce99);
        continue;
      }
      const tint = [0x679843, 0x75ad43, 0xc4d957, 0xd2da70][Math.floor(rng() * 4)];
      const h = 0.08 + rng() * 0.19;
      for (let i = 0; i < 3; i++) {
        const u = x + (i - 1) * 0.09,
          v = z + (rng() - 0.5) * 0.21;
        grass.triangle(
          [u - 0.045, y, v],
          [u + 0.045, y, v + 0.02],
          [u + (i - 1) * 0.095, y + h + rng() * 0.07, v - 0.05],
          tint
        );
      }
      if (rng() < 0.19) {
        const colour = [0xfff4c7, 0xffc530, 0xff9154, 0xf9f7db, 0xc18ad7][Math.floor(rng() * 5)];
        for (let i = 0; i < 3; i++) {
          const u = x + rng() * 0.24,
            v = z + rng() * 0.18,
            top = y + h * 0.9 + rng() * 0.08;
          grass.triangle([u - 0.057, top, v], [u + 0.07, top, v], [u, top + 0.09, v - 0.042], colour);
          grass.triangle(
            [u - 0.06, top, v],
            [u + 0.06, top + 0.025, v],
            [u, top - 0.016, v + 0.085],
            colour
          );
        }
      }
    }
  }
  coast.finish(parent, { twoSided: true });
  grass.finish(parent, { twoSided: true, shadow: false });
  return surfaces;
}

export function groundPoint(p: Point, offset = 0): V {
  return [p.x, height(p.x, p.z) + offset, p.z];
}
