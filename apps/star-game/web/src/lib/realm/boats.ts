import * as T from 'three';
import type { Snapshot } from '../world.svelte';
import { clamp } from '../world.svelte';
import { Shapes, white, dark, gold, oak, cedar, group } from './shapes';

function ferry(parent: T.Object3D) {
  const hull = new Shapes();
  for (let i = -6; i <= 6; i++) {
    const z = i * 0.48,
      k = 1 - (i / 7) ** 2;
    const w = 2.48 * k + 0.39;
    hull.box([0, 0.28, z], [w, 0.88, 0.5], 0x305065);
    hull.box([0, 0.68, z], [w + 0.08, 0.17, 0.5], 0xcb593b);
    hull.box([0, 0.81, z], [w + 0.16, 0.15, 0.5], cedar);
    for (const side of [-1, 1]) hull.post([(side * w) / 2, 0.92, z], 0.043, 0.29, oak);
  }
  hull.box([0, 1.36, -1.06], [1.92, 1.02, 1.77], white);
  hull.box([0, 1.93, -1.06], [2.17, 0.2, 2.05], 0x295d6e);
  for (let i = -1; i <= 1; i++) {
    hull.box([i * 0.53, 1.53, -0.15], [0.44, 0.44, 0.09], 0x428692);
    for (const side of [-1, 1])
      hull.box([side * 0.97, 1.5, -1.06 + i * 0.51], [0.09, 0.42, 0.38], 0x385767);
  }
  hull.post([0, 3.22, 0.5], 0.086, 5.28, oak, 0.66);
  hull.beam([0, 5.71, 0.5], [0, 1, 2.94], 0.025, dark);
  hull.beam([0, 5.84, 0.5], [0, 2, -1.67], 0.025, dark);
  hull.triangle([0, 5.27, 0.58], [0, 1.74, 0.58], [0, 1.46, 2.9], white);
  hull.triangle([0, 5.36, 0.4], [-0.08, 2.14, -1.53], [0, 2.26, 0.42], 0xffb943);
  hull.triangle([0, 5.79, 0.5], [0.16, 5.41, -0.59], [0, 5.24, 0.5], 0xe5492e);
  hull.post([0, 5.86, 0.5], 0.11, 0.2, gold);
  return hull.finish(parent, { twoSided: true });
}

function riverLamp(parent: T.Object3D) {
  const s = new Shapes();
  s.post([0, 0.06, 0], 0.29, 0.095, 0xf48137, 1.2, 6);
  s.post([0, 0.28, 0], 0.195, 0.358, 0xffd456, 0.91, 6);
  s.post([0, 0.5, 0], 0.23, 0.132, 0xfb6328, 0.38, 6);
  s.oval([0, 0.61, 0], [0.17, 0.18, 0.17], 0xfff6b8);
  return s.finish(parent, { lit: false });
}

export function boats(parent: T.Object3D) {
  const ship = ferry(parent);
  const lights = group(parent);
  const lamps: T.Mesh[] = [];
  return function update(snapshot: Snapshot | undefined, now: number, time: number) {
    if (!snapshot) return;
    const eta = snapshot.nextArrival;
    const phase = eta ? clamp(1 - (eta - now) / (snapshot.interval * 1000)) : 1;
    const voyage = clamp((phase - 0.14) / 0.86);
    const arc = Math.sin(voyage * Math.PI);
    ship.position.set(
      3.6 + arc * 13,
      0.08 + 0.055 * Math.cos(time * 2),
      16 + arc * 8 + 4 * Math.sin(voyage * Math.PI * 2)
    );
    ship.rotation.set(0.021 * Math.sin(time), voyage * Math.PI * 2, 0.042 * Math.sin(time * 1.3));
    const active = snapshot.lanterns.filter((item) => now - item.at < 45000);
    while (lamps.length < active.length) lamps.push(riverLamp(lights));
    lamps.forEach((lamp, i) => {
      lamp.visible = i < active.length;
      if (!lamp.visible) return;
      const age = (now - active[i].at) / 1000;
      lamp.position.set(
        -2.3 - age * 0.43,
        0.055 + Math.sin(time * 1.8 + i) * 0.06,
        17.6 + age * 0.19 + 0.37 * Math.cos(age * 0.8)
      );
      lamp.rotation.y = age * 0.2;
    });
  };
}
