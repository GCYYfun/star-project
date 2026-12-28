import * as T from 'three';
import { Shapes, dark, gold, group, oak, tau, white } from './shapes';

const brick = 0xc24731,
  teal = 0x235765,
  slate = 0x354756;
function hatch(s: Shapes, h: number, depth: number, width: number, tint: number, angle = 0) {
  const outward = (offset: number): [number, number, number] => [
    Math.sin(angle) * offset,
    h,
    Math.cos(angle) * offset
  ];
  s.box(outward(depth), [width + 0.15, width * 1.53, 0.16], slate, [0, angle, 0]);
  s.box(outward(depth + 0.1), [width, width * 1.28, 0.09], tint, [0, angle, 0]);
  s.box(outward(depth + 0.16), [0.056, width * 1.31, 0.032], dark, [0, angle, 0]);
  s.box(outward(depth + 0.16), [width, 0.055, 0.035], dark, [0, angle, 0]);
  s.box(
    [Math.sin(angle) * depth, h - width * 0.76, Math.cos(angle) * depth],
    [width + 0.25, 0.115, 0.34],
    white,
    [0, angle, 0]
  );
}

export function tower(root: T.Group) {
  const s = new Shapes();
  s.post([0, 0.16, 0], 2.06, 0.58, 0x898077, 0.98, 16);
  s.post([0, 0.6, 0], 1.8, 0.78, slate, 0.96, 16);
  const radius = (h: number) => 1.76 - h * 0.084;
  for (const [i, h] of [0.91, 2.59, 4.19, 5.82, 7.5].entries()) {
    const r = radius(h);
    s.post([0, h + 0.84, 0], r, 1.68, i % 2 ? brick : 0xffebc0, radius(h + 1.68) / r, 16);
    if (i % 2 === 0)
      for (let j = 0; j < 4; j++)
        hatch(s, h + 0.85, r - 0.065, 0.47, 0xffb54a, (j * tau) / 4 + 0.52 * i);
  }
  s.post([0, 9.15, 0], 1.18, 0.42, slate, 1.3, 16);
  s.post([0, 9.43, 0], 1.64, 0.24, teal, 1, 16);
  for (let j = 0; j < 16; j++) {
    const a = (tau * j) / 16;
    s.post([1.55 * Math.sin(a), 9.88, 1.55 * Math.cos(a)], 0.04, 0.8, slate, 1, 6);
    s.beam(
      [1.55 * Math.sin(a), 10.27, 1.55 * Math.cos(a)],
      [1.55 * Math.sin(a + tau / 16), 10.27, 1.55 * Math.cos(a + tau / 16)],
      0.038,
      slate
    );
    if (j % 2 === 0) s.post([0.85 * Math.sin(a), 10.47, 0.85 * Math.cos(a)], 0.064, 1.88, slate);
  }
  s.post([0, 9.74, 0], 1, 0.44, 0xa03d30, 1, 12);
  s.post([0, 11.37, 0], 1.29, 0.18, dark, 1, 12);
  s.post([0, 11.95, 0], 1.39, 1.13, brick, 0.16, 12);
  s.post([0, 12.95, 0], 0.06, 0.99, 0x453d47);
  s.oval([0, 12.51, 0], [0.38, 0.39, 0.38], gold);
  s.triangle([0, 13.41, 0], [1.08, 13.18, 0], [0, 12.97, 0], 0xeb7938);
  s.box([0, 1.09, 1.69], [0.85, 1.53, 0.15], oak);
  s.post([0, 2, 1.76], 0.57, 0.21, teal, 0.94, 8);
  s.finish(root, { twoSided: true });
  const light = new Shapes();
  light.post([0, 10.54, 0], 0.84, 1.43, 0xffde64, 1, 8);
  light.post([0, 10.64, 0], 0.87, 0.6, 0xfff4b8, 1, 8);
  const lamp = light.finish(root, { lit: false });
  return lamp;
}

export function mill(root: T.Group) {
  const house = new Shapes();
  house.post([0, 0.32, 0], 2.04, 0.79, 0x706762, 0.94, 12);
  house.post([0, 2.52, 0], 1.95, 4.24, 0xffd69b, 0.68, 12);
  for (let n = 0; n < 12; n++) {
    const a = (tau * n) / 12;
    house.beam(
      [1.93 * Math.sin(a), 0.55, 1.93 * Math.cos(a)],
      [1.31 * Math.sin(a), 4.68, 1.31 * Math.cos(a)],
      0.063,
      oak
    );
    if (n % 3 === 0) hatch(house, 2.86, 1.56, 0.62, 0x38717d, a + 0.22);
  }
  house.post([0, 2.1, 0], 1.75, 0.18, oak, 1, 12);
  house.post([0, 4.28, 0], 1.61, 0.34, dark, 1, 12);
  for (let n = 0; n < 4; n++) {
    const r = 1.96 - n * 0.43;
    house.post([0, 4.68 + n * 0.55, 0], r, 0.76, [0x294e61, 0x2b6975, 0x31818a, 0x438c91][n], 0.59, 12);
  }
  house.post([0, 6.89, 0], 0.24, 0.6, 0xb26635, 0.03, 10);
  house.box([0, 1.17, 1.91], [1.12, 1.78, 0.19], oak);
  house.box([0, 2.17, 1.94], [1.52, 0.14, 0.98], brick, [0.24, 0, 0]);
  house.finish(root);
  const hub = group(root, 0, 4.4, 2.36);
  const blades = new Shapes();
  blades.post([0, 0, 0], 0.29, 2.12, oak, 0.83, 10, [Math.PI / 2, 0, 0]);
  blades.rock([0, 0, 0.18], [0.62, 0.62, 0.57], gold);
  for (let n = 0; n < 4; n++) {
    const a = (n * tau) / 4;
    const pt = (u: number, v: number, z = 0.0): [number, number, number] => [
      u * Math.cos(a) + v * Math.sin(a),
      v * Math.cos(a) - u * Math.sin(a),
      z
    ];
    blades.beam(pt(0, 0), pt(0, 3.96), 0.079, oak);
    blades.beam(pt(0.43, 1.32), pt(0.83, 3.96), 0.04, oak);
    for (let i = 0; i < 6; i++) {
      const y = 1.33 + i * 0.44,
        w = 0.44 + i * 0.068;
      blades.box(pt(w * 0.5, y + 0.19), [w, 0.407, 0.05], i === 4 ? 0xd55034 : 0xffecbd, [0, 0, -a]);
    }
  }
  blades.finish(hub, { twoSided: true });
  root.rotation.y = -0.48;
  return hub;
}

export function cabin(root: T.Group) {
  const house = new Shapes();
  house.box([0, 0.16, 0], [3.78, 0.55, 3.34], 0x7d7464);
  house.box([0, 1.51, 0], [3.48, 2.28, 3.05], 0xffdc96);
  for (let i = -1; i <= 1; i += 2) {
    house.triangle([-1.72, 2.64, i * 1.52], [1.72, 2.64, i * 1.52], [0, 4.13, i * 1.52], white);
    for (let j = -1; j <= 1; j += 2) house.post([i * 1.71, 1.43, j * 1.51], 0.11, 2.67, oak, 1, 6);
    for (let j = 0; j < 6; j++) {
      const r = 0.17 + j * 0.36;
      house.box([i * r, 4.13 - r * 0.83, 0], [0.61, 0.19, 3.9], j % 2 ? brick : 0xd55831, [
        0,
        0,
        -i * 0.7
      ]);
    }
    house.box([i * 1.02, 1.64, 1.56], [0.78, 0.9, 0.16], teal);
    house.box([i * 1.02, 1.64, 1.64], [0.48, 0.67, 0.11], gold);
  }
  house.post([0, 4.14, 0], 0.16, 4.05, 0x8e3c32, 1, 8, [Math.PI / 2, 0, 0]);
  house.box([0, 1.27, 1.57], [0.84, 1.71, 0.19], oak);
  house.box([0, 0.38, 1.86], [1.27, 0.23, 0.52], oak);
  house.box([1.1, 3.62, -0.9], [0.56, 1.48, 0.54], 0xad7451);
  house.box([1.1, 4.39, -0.9], [0.71, 0.23, 0.68], 0x69584c);
  house.finish(root, { twoSided: true });
  root.rotation.y = -0.56;
}
