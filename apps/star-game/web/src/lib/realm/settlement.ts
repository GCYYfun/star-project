import * as T from 'three';
import { built, type Scene, type Site, type Snapshot } from '../world.svelte';
import { cabin, mill, tower } from './buildings';
import type { Daylight } from './daylight';
import { signals } from './signals';
import { boulders, bush, evergreen } from './groves';
import { Shapes, cedar, dark, gold, group, oak, tau, white, type V } from './shapes';
import { DECK, groundPoint, height } from './terrain';

export function pier(parent: T.Object3D, bridge: boolean) {
  const timber = new Shapes();
  const width = bridge ? 1.38 : 1.78;
  const length = bridge ? 8.4 : 7.36;
  const z = bridge ? -16 : 16.8;
  for (let i = 0; i < 24; i++) {
    timber.box(
      [0, DECK - 0.09, z - length * 0.5 + ((i + 0.5) * length) / 24],
      [width * 2 + 0.07 * Math.sin(3.57 * i), 0.2, length / 24 - 0.017],
      [0xc68951, 0xb67649, 0xbe8355, 0xd4995d][i % 4]
    );
  }
  for (const x of [-width + 0.04, width - 0.04]) {
    timber.box([x, DECK - 0.28, z], [0.24, 0.27, length], oak);
    for (let i = 0; i <= 4; i++) {
      const u = z + length * (i / 4 - 0.5);
      timber.post([x, 0.68, u], 0.116, 1.69, oak, 0.88);
      timber.post([x, 1.47, u], 0.128, 0.13, 0xdcb472);
      timber.post([x, 1.31, u], 0.118, 0.12, dark);
      if (i < 4) {
        timber.beam([x, 1.37, u], [x, 1.15, u + length / 8], 0.035, 0xf6d78c);
        timber.beam([x, 1.15, u + length / 8], [x, 1.37, u + length / 4], 0.035, 0xf6d78c);
      }
    }
  }
  return timber.finish(parent);
}

function fire(parent: T.Object3D) {
  const base = new Shapes(),
    sparks = new Shapes();
  for (let i = 0; i < 11; i++) {
    const a = (i * tau) / 11;
    base.rock(
      [Math.cos(a) * 0.78, 0.095, Math.sin(a) * 0.78],
      [0.49, 0.33, 0.4],
      i % 2 ? 0x716867 : 0x827970,
      [0.09, a, 0.22]
    );
    if (i % 2 === 0)
      base.beam([Math.cos(a) * 0.61, 0.09, Math.sin(a) * 0.61], [0, 0.48, 0], 0.11, cedar);
    const r = (i % 3) * 0.13;
    sparks.post(
      [Math.cos(a) * r, 0.54, Math.sin(a) * r],
      0.23,
      0.79 + Math.sin(i * 12) * 0.36,
      [0xffe445, 0xff6f22, 0xffa222][i % 3],
      0.03,
      6,
      [r, a, 0.2]
    );
  }
  base.finish(parent);
  const flame = sparks.finish(parent, { lit: false });
  const ember = new Shapes();
  for (let n = 0; n < 12; n++)
    ember.rock(
      [Math.sin(n * 6) * 0.31, 0.56 + n * 0.12, Math.cos(n * 6) * 0.21],
      [0.056, 0.104, 0.06],
      gold
    );
  const dust = ember.finish(parent, { lit: false });
  return (t: number) => {
    flame.rotation.y = t * 1.6;
    flame.scale.y = 0.93 + 0.13 * Math.sin(t * 12);
    dust.rotation.y = t;
    dust.position.y = (t * 0.53) % 1.28;
  };
}

function ancient(site: Site, parent: T.Object3D) {
  const stone = new Shapes();
  if (site.id === 'marker') {
    stone.rock([0, 0.3, 0], [1.45, 0.83, 1.19], 0x667878);
    stone.box([0, 0.99, 0], [0.85, 1.52, 0.51], 0xb2afa0, [0.02, 0, -0.19]);
    for (let n = 0; n < 5; n++)
      stone.box(
        [0.07, 1.42 - 0.13 * n, 0.28],
        [n % 2 ? 0.27 : 0.46, 0.04, 0.048],
        0x4c675f,
        [0, 0, -0.19]
      );
  } else {
    stone.post([0, 0.11, 0], 1.72, 0.46, 0x768892, 0.94, 12);
    stone.post([0, 0.43, 0], 1.51, 0.33, 0x98a39c, 0.99, 12);
    for (const side of [-1, 1]) {
      for (let n = 0; n < 4; n++)
        stone.box([side * 1.09, 0.8 + n * 0.7, 0], [0.58, 0.66, 0.88], 0x768b86, [0, n * 0.17, 0]);
      stone.box([side * 1.09, 3.22, 0], [0.83, 0.24, 1.1], 0xafb9a3);
      stone.box([side * 1.09, 1.9, 0.46], [0.085, 1.36, 0.085], 0xe5d794);
    }
    stone.box([0, 3.54, 0], [3.45, 0.54, 1.32], 0xb5b8a7, [0, 0.12, 0]);
    stone.box([0, 3.87, 0], [3.75, 0.19, 1.39], 0x819d62);
    stone.rock([0, 1.72, 0], [0.69, 1.39, 0.69], 0x55ebd6, [0.2, 0.2, 0.12]);
  }
  stone.finish(parent);
}

function beacon(root: T.Group) {
  const stand = new Shapes();
  stand.post([0, 0.35, 0], 1, 0.81, 0x497078, 0.72);
  stand.post([0, 1, 0], 0.7, 0.8, white, 0.6);
  stand.post([0, 1.45, 0], 0.75, 0.16, gold);
  for (let n = 0; n < 6; n++) {
    const t = (n * tau) / 6;
    stand.post([Math.sin(t) * 0.6, 1.94, Math.cos(t) * 0.6], 0.08, 1.11, gold, 0.25);
  }
  stand.finish(root);
  const star = new Shapes();
  star.rock([0, 2.72, 0], [0.91, 2, 0.91], 0x8cfff0, [0.12, 0, 0.17]);
  return star.finish(root, { lit: false });
}

function stake(parent: T.Group) {
  const sign = new Shapes();
  sign.post([0, 0.59, 0], 0.064, 1.29, oak);
  sign.box([0, 1.05, 0], [1.12, 0.51, 0.12], cedar, [0, 0, -0.08]);
  sign.box([0, 1.05, 0.064], [0.31, 0.075, 0.03], white);
  sign.box([0, 1.05, 0.065], [0.075, 0.31, 0.03], white);
  return sign.finish(parent);
}

function bundle(parent: T.Group) {
  const stack = new Shapes();
  for (let i = 0; i < 6; i++)
    stack.post(
      [((i % 3) - 1) * 0.29, 0.17 + Math.floor(i / 3) * 0.25, 0],
      0.157,
      1.28,
      i % 2 === 0 ? oak : cedar,
      0.88,
      8,
      [Math.PI / 2, 0, 0]
    );
  stack.box([0, 0.29, 0], [0.95, 0.61, 0.12], dark);
  return stack.finish(parent);
}

export function settlement(parent: T.Object3D, sites: Site[]) {
  const objects = new Map<string, T.Group>();
  const stock = new Map<string, T.Group>();
  const works = new Map<string, { marker: T.Object3D; materials: T.Object3D; building: T.Group }>();
  const dock = pier(parent, false);
  let vane: T.Group, lamp: T.Mesh, star: T.Mesh;
  let camp: (t: number) => void;
  for (const site of sites) {
    const root = group(parent, ...groundPoint(site.point));
    objects.set(site.id, root);
    if (site.material) {
      const available = group(root);
      const s = new Shapes();
      stock.set(site.id, available);
      if (site.material === 'wood') evergreen(s, [0, 0, 0], 1.38, site.id === 'pine');
      if (site.material === 'stone') boulders(s, [0, 0, 0], 1.14);
      if (site.material === 'berries') bush(s, [0, 0, 0], 1.22, true);
      s.finish(available);
      const remnant = new Shapes();
      if (site.material === 'wood') remnant.post([0, 0.19, 0], 0.31, 0.46, oak, 0.91);
      else if (site.material === 'stone') boulders(remnant, [0, -0.1, 0], 0.48);
      else bush(remnant, [0, -0.13, 0], 0.64);
      remnant.finish(root);
    } else if (site.blueprint) {
      const building = group(root);
      if (site.id === 'bridge') {
        building.position.set(0, -DECK, 12);
        pier(building, true);
      } else if (site.id === 'shelter') cabin(building);
      else star = beacon(building);
      const marker = stake(root),
        materials = bundle(root);
      materials.position.x = site.id === 'bridge' ? 1.55 : -0.96;
      works.set(site.id, { marker, materials, building });
    } else if (site.id === 'tower') lamp = tower(root);
    else if (site.id === 'mill') vane = mill(root);
    else if (site.id === 'camp') camp = fire(root);
    else ancient(site, root);
  }
  const lights = signals(parent, objects, star!);
  const extras = new Shapes();
  // Noticeboard, mooring crates and the clothesline that frames the trail into town.
  for (const x of [-3.25, 3.25]) {
    extras.post([x, height(x, 12.1) + 2.33, 12.1], 0.085, 4.8, oak, 0.77);
    extras.post([x, height(x, 12.1) + 4.77, 12.1], 0.135, 0.17, gold);
  }
  const cord = (x: number): V => [x, 5.01 + x * x * 0.049, 12.1];
  for (let i = -6; i <= 6; i++) {
    const x = i * 0.5,
      a = cord(x - 0.25),
      b = cord(x + 0.25);
    extras.beam(a, b, 0.021, dark);
    extras.triangle(
      a,
      b,
      [x, cord(x)[1] - 0.54, 12.12],
      [0xf9ba45, 0xe95135, 0x2b929d, white][(i + 6) % 4]
    );
  }
  for (const [x, z] of [
    [2.4, 12.8],
    [-2.6, 13.4],
    [-2.15, 12.7]
  ]) {
    const y = height(x, z);
    extras.box([x, y + 0.37, z], [0.72, 0.76, 0.72], cedar);
    for (const t of [-0.28, 0.28]) extras.box([x, y + 0.37 + t, z], [0.78, 0.07, 0.78], oak);
    extras.box([x, y + 0.38, z + 0.373], [0.08, 0.87, 0.043], oak, [0, 0, 0.81]);
  }
  extras.finish(parent, { twoSided: true });
  return {
    dock,
    objects,
    update(scene: Scene, harbor: Snapshot | undefined, now: number, t: number, phase: Daylight) {
      vane.rotation.z = t * 0.39;
      lamp.visible = !!harbor?.lit;
      lights(lamp.visible, t, phase);
      star.rotation.y = t;
      camp(t);
      for (const [id, obj] of stock) obj.visible = scene.ready[id] <= now;
      for (const [id, obj] of works) {
        const phase = scene.projects[id];
        obj.building.visible = built(phase);
        obj.marker.visible = !obj.building.visible;
        obj.materials.visible = phase.planned && !obj.building.visible;
      }
    }
  };
}
