import { SceneClock } from './clock';

/** Wire projections are validated by SWP before this read-only client sees them. */
export type HarborEvent = {
  id: number;
  kind: 'dusk' | 'lit' | 'arrival' | 'delay';
  day: number;
  at: number;
};
export type Snapshot = {
  day: number;
  lit: boolean;
  ship: string;
  pier: string;
  interval: number;
  now: number;
  nextArrival: number | null;
  events: HarborEvent[];
  players: { id: string; name: string; x: number }[];
  lanterns: { id: string; at: number }[];
};
export type Material = 'wood' | 'stone' | 'berries' | 'crystal';
export type Items = Record<Material, number>;
export type Pack = { energy: number; items: Items; found: string[] };
export type Point = { x: number; z: number };
export type Route = { start: number; end: number; points: Point[] };
export type Actor = {
  id: string;
  name: string;
  role: 'agent' | 'human';
  route: Route;
  activity: string;
  until: number;
};
export type Project = { site: string; need: Items; paid: Items; planned: boolean };
export type Site = {
  id: string;
  name: string;
  point: Point;
  radius: number;
  material: Material | null;
  blueprint: Items | null;
  discovery: boolean;
  north: boolean;
};
export type Verb = 'gather' | 'inspect' | 'rest' | 'eat' | 'supply' | 'plan' | 'build';
export type Scene = {
  now: number;
  actors: Actor[];
  sites: Site[];
  trees: Point[];
  projects: Record<string, Project>;
  ready: Record<string, number>;
  stores: Items;
  facts: { id: number; at: number; actor: string; site: string; text: string }[];
};

export const goods: Record<Material, string> = {
  wood: '木材',
  stone: '石料',
  berries: '野莓',
  crystal: '晶石'
};
export const materials = Object.keys(goods) as Material[];
export const built = (project: Project) =>
  project.planned && materials.every((m) => project.paid[m] >= project.need[m]);
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
export const clamp = (n: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n));

export function position(route: Route, time: number): Point {
  const path = route.points;
  if (time >= route.end) return path[path.length - 1];
  if (time <= route.start) return path[0];
  let length = 0;
  for (let i = 1; i < path.length; i++) length += distance(path[i - 1], path[i]);
  let remaining = (length * (time - route.start)) / (route.end - route.start);
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i],
      span = distance(a, b);
    if (remaining < span)
      return { x: a.x + ((b.x - a.x) * remaining) / span, z: a.z + ((b.z - a.z) * remaining) / span };
    remaining -= span;
  }
  return path[path.length - 1];
}

export class World {
  snapshot = $state.raw<Snapshot>();
  scene = $state.raw<Scene>();
  readonly clock = new SceneClock();

  time() {
    return this.clock.time();
  }

  harbor(snapshot: Snapshot) {
    if (this.snapshot && snapshot.now < this.snapshot.now) return;
    this.snapshot = snapshot;
    this.clock.observe(snapshot.now);
  }

  island(scene: Scene) {
    if (this.scene && scene.now < this.scene.now) return;
    this.scene = scene;
    this.clock.observe(scene.now);
  }

  person(id: string) {
    return this.scene?.actors.find((actor) => actor.id === id);
  }
  site(id: string) {
    return this.scene?.sites.find((site) => site.id === id);
  }
  point(id: string, time = this.time()) {
    const actor = this.person(id);
    return actor ? position(actor.route, time) : this.site(id)?.point;
  }
}
