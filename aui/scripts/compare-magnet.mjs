// Optional behavioural check against the desktop ?magnetsim input path.
// Only the local checkout executes the reference field. The library ships an
// independent spring simulation and no part of this fixture or the model kit.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkout, revision, git } from './reference.mjs';
import { createMagnetDemo, layout, screenWidth, screenHeight } from '../src/lib/showcase/magnet.ts';

const source = 'sites/home/src/magnet/field.ts';
if (git('rev-parse', 'HEAD').trim() !== revision || git('status', '--porcelain', '--', source).trim())
  throw new Error('请使用未修改的 Libraries.dev ' + revision + ' 检出目录');
const { MagneticField } = await import(pathToFileURL(join(checkout, source)).href);
const directory = resolve(process.argv[3] || 'test-results/aui/magnet');
const screen = { left: 0, top: 0, right: screenWidth, bottom: screenHeight };
const positions = [
  [330, 90],
  [310, 180],
  [250, 50],
  [160, 218],
  [-15, 195],
  [160, -5],
  [500, 180],
  [-100, 250],
  [150, 436],
  [265, 396],
  [17, 48],
  [80, 9],
  [299, 281],
  [-16, 150],
  [56, 330],
  [222, 100],
  [140, 164],
  [409, 390],
  [290, 55],
  [360, 240],
  [75, 364]
];
const routes = [
  ...positions.map(([x, y]) => ({ name: x + ',' + y, read: () => ({ x, y }) })),
  { name: 'drag', read: (t) => ({ x: 365 - t * 410, y: 135 + t * 115 }) },
  { name: 'circle', read: (t) => ({ x: 160 + 195 * Math.cos(t * 6), y: 200 + 226 * Math.sin(t * 6) }) }
];
const round = (n) => Math.round(n * 1000) / 1000;
const magnitude = (parts) => Math.max(...parts.map((p) => Math.hypot(p[0], p[1])));
const poses = (parts) => parts.map(([x, y, r]) => [round(x), round(y), round(r)]);
const results = [];
for (const { name, read } of routes) {
  const field = new MagneticField();
  field.screenCorner = 24;
  const demo = createMagnetDemo();
  const frames = [];
  for (let i = 0; i < 116; i++) {
    const held = i >= 5 && i < 50;
    const point = held ? read((i - 5) / 44) : null;
    const now = 60 + i * 0.016;
    layout.forEach(([x, y, w, h], j) =>
      field.setHome(String(j), { left: x, right: x + w, top: y, bottom: y + h }, Math.min(w, h) * 0.25)
    );
    field.step(
      {
        t: now * 1000,
        pos: point,
        spread: 20,
        height: null,
        presence: 1,
        pull: held ? 0.8 : 0,
        strength: held ? 80 : 0,
        delta: held ? [0, 0, -40] : [0, 0, 0],
        tooClose: false,
        calibrating: false
      },
      now,
      screen,
      1
    );
    const original = poses(Array.from(field.parts.values(), (p) => [p.ox, p.oy, p.angle]));
    const svelte = poses(demo.step(0.016, point).map((p) => [p.x, p.y, p.angle]));
    const error = round(
      original.reduce((sum, [x, y], j) => sum + Math.hypot(x - svelte[j][0], y - svelte[j][1]), 0) /
        layout.length
    );
    const rotation = round(
      original.reduce((sum, [, , a], j) => sum + (Math.abs(a - svelte[j][2]) * 180) / Math.PI, 0) /
        layout.length
    );
    const maxDistance = round(
      Math.max(...original.map(([x, y], j) => Math.hypot(x - svelte[j][0], y - svelte[j][1])))
    );
    frames.push({ at: i * 16, point, original, svelte, error, rotation, maxDistance });
  }
  const stats = (key) => ({
    peak: round(Math.max(...frames.map((f) => magnitude(f[key])))),
    settleMs: (frames.findLastIndex((f) => magnitude(f[key]) >= 1) - 49) * 16,
    final: round(magnitude(frames.at(-1)[key]))
  });
  const original = stats('original'),
    svelte = stats('svelte');
  const mean = round(frames.reduce((a, f) => a + f.error, 0) / frames.length);
  const moving = frames.filter((f) => f.point);
  const heldMean = round(moving.reduce((n, f) => n + f.error, 0) / moving.length);
  const heldAngle = round(moving.reduce((n, f) => n + f.rotation, 0) / moving.length);
  const maxDistance = Math.max(...frames.map((f) => f.maxDistance));
  results.push({ name, original, svelte, mean, heldMean, heldAngle, maxDistance, frames });
  if (
    [original, svelte].some(
      (p) => !Number.isFinite(p.peak) || p.peak < 1 || p.settleMs < 16 || p.final >= 1
    )
  )
    process.exitCode = 1;
  console.log(
    name,
    'peak px',
    original.peak,
    svelte.peak,
    'settle ms',
    original.settleMs,
    svelte.settleMs,
    'mean error px',
    mean
  );
}
mkdirSync(directory, { recursive: true });
writeFileSync(join(directory, 'results.json'), JSON.stringify({ revision, screen, layout, results }));
