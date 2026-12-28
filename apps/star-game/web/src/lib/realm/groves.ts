import * as T from 'three';
import { random, Shapes, tau, type V } from './shapes';
import { height } from './terrain';

export function evergreen(s: Shapes, base: V, k: number, deep = false) {
  const [x, y, z] = base;
  const shade = deep
    ? [0x195957, 0x227766, 0x379768, 0x66b36c]
    : [0x266053, 0x3c8962, 0x68a75c, 0x90c353];
  s.post([x, y + k * 0.9, z], 0.15 * k, k * 1.93, 0x6c4937, 0.64, 7);
  for (let n = 0; n < 4; n++) {
    const r = k * (0.95 - 0.16 * n);
    s.post([x, y + (1.34 + n * 0.52) * k, z], r, k * 1.42, shade[n], 0, 8, [0.01, n * 0.59, 0.02]);
  }
}

function oak(s: Shapes, base: V, k: number, rng: () => number, autumn: boolean) {
  const [x, y, z] = base;
  const shade = autumn
    ? [0xc36734, 0xe48235, 0xf39e37, 0xffc357]
    : [0x448256, 0x7ba847, 0x97bc47, 0xbccf51];
  const p: V = [x + k * 0.08, y + k * 1.67, z];
  s.beam([x, y - 0.1, z], p, k * 0.18, 0x754631, 0.69);
  for (let i = 0; i < 7; i++) {
    const t = (tau * i) / 7;
    const r = k * (0.39 + rng() * 0.49);
    const top: V = [x + r * Math.cos(t), y + k * (1.8 + rng() * 0.71), z + r * Math.sin(t)];
    s.beam([x, y + k * 1.05, z], top, 0.077 * k, 0x905c3d, 0.52);
    const a = k * (1.25 + rng() * 0.7);
    s.rock(top, [a, a * 0.82, a], shade[1 + (i % 2)], [0.27, t, 0.22]);
  }
  s.oval([x, y + 2.8 * k, z], [1.88 * k, 1.4 * k, 1.8 * k], shade[3], [0.3, 1, 0.2]);
}

export function boulders(s: Shapes, base: V, scale = 1) {
  const [x, y, z] = base;
  const rng = random(1976);
  for (let n = 0; n < 5; n++) {
    const t = (tau * n) / 5;
    const w = (n === 0 ? 1.65 : rng() * 0.47 + 0.7) * scale;
    const d = n === 0 ? 0 : 0.64 * scale;
    s.rock(
      [x + d * Math.cos(t), y + 0.18 * w, z + d * Math.sin(t)],
      [w, w * 0.97, w * 0.95],
      [0x88939c, 0xa8aaa1, 0x7b8996, 0x939794, 0xc2b7a4][n],
      [0.13, n * 0.31, 0.34]
    );
  }
  for (let n = 0; n < 4; n++) {
    const u = x + (0.27 - n * 0.15) * scale;
    s.post(
      [u, y + 0.77 * scale, z + (0.25 + n * 0.08) * scale],
      0.075 * scale,
      0.32 * scale,
      n % 2 ? 0xdaf8ef : 0x92c9d7,
      0.12,
      5,
      [0.34, n * 0.16, 0.2 * n]
    );
  }
}

export function bush(s: Shapes, base: V, k: number, berries = false) {
  const [x, y, z] = base;
  for (let i = 0; i < 5; i++) {
    const t = (tau * i) / 5;
    const u = x + Math.sin(t) * k * 0.32,
      v = z + Math.cos(t) * k * 0.4,
      w = k * (0.74 + 0.16 * (i % 3));
    s.rock([u, y + w * 0.38, v], [w, w * 0.8, w], i % 2 ? 0x6ea540 : 0x509950, [0.1, t, 0.3]);
    if (berries) {
      for (let j = 0; j < 3; j++)
        s.rock(
          [u + (j - 1) * 0.13, y + w * 0.76 - 0.06 * (j % 2), v + 0.12 * (j % 2)],
          [0.15, 0.15, 0.15],
          j === 1 ? 0xff7b58 : 0xcb3346
        );
    }
  }
}

export function groves(parent: T.Object3D, trees: { x: number; z: number }[]) {
  const s = new Shapes();
  const rng = random(1402);
  trees.forEach(({ x, z }, i) => {
    const root: V = [x, height(x, z) - 0.05, z],
      k = 0.8 + rng() * 0.86;
    if (i % 5 === 2 || i % 6 === 1) oak(s, root, k, rng, i % 3 === 1);
    else evergreen(s, root, k, i % 3 === 0);
    bush(s, [x + 0.63, root[1], z + 0.21], 0.65 + rng() * 0.37);
  });
  for (let i = 0; i < 110; i++) {
    const t = rng() * tau;
    const x = Math.cos(t) * 21.3,
      z = Math.sin(t) * 14.6;
    if (Math.abs(x) < 2.4) continue;
    if (i % 3 === 0) bush(s, [x, height(x, z), z], 0.54 + rng() * 0.62);
    else s.rock([x, height(x, z), z], [0.58 + rng(), 0.3 + rng() * 0.52, 0.68], 0x858872, [t, 0.5, 0.1]);
  }
  s.finish(parent);
}
