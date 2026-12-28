/** Render one authoritative projection. Rendering never mutates inventory or world position. */
import * as T from 'three';
import { type World, type Point, type Scene, position, distance, clamp } from '../world.svelte';
import { character } from './characters';
import { View } from './camera';
import { FramePacing } from './pacing';
import { Controls } from './controls';
import { settlement } from './settlement';
import { groves } from './groves';
import { group, release } from './shapes';
import { groundPoint, land, height } from './terrain';
import { weather } from './weather';
import { daylight } from './daylight';
import { illumination } from './illumination';
import { boats } from './boats';

import { layout, type Marker, type Label } from './labels';
export type Frame = {
  labels: Label[];
  heads?: Marker[];
  player?: { x: number; y: number };
  time: number;
  direction: number;
  overview: boolean;
  point?: Point;
};
export type State = {
  world: World;
  me: () => string;
  active: () => boolean;
  dialogue: () => string;
  selected: () => string;
  frame: (frame: Frame) => void;
  move: (d: Point | null) => void;
  aim: (target: string | Point) => void;
  interact: () => void;
  panel: () => void;
  fail: () => void;
};
export type Realm = ReturnType<typeof start>;

export function start(canvas: HTMLCanvasElement, state: State) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance'
  });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const gl = renderer.getContext();
  const pacing = gl instanceof WebGL2RenderingContext ? new FramePacing(gl) : undefined;
  const view = new View();
  const scene = new T.Scene();
  scene.background = new T.Color(0x8bd3eb);
  const light = illumination(scene);
  const climate = weather(scene);
  const surfaces = land(scene);

  const passages = boats(scene);
  const residents = group(scene);
  const figures = new Map<string, ReturnType<typeof character>>();
  let village: ReturnType<typeof settlement> | undefined;
  const beacon = new T.Mesh(
    new T.RingGeometry(0.46, 0.517, 48),
    new T.MeshBasicMaterial({
      color: 0xffec8d,
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false
    })
  );
  beacon.rotation.x = -Math.PI / 2;
  scene.add(beacon);
  const ray = new T.Raycaster();
  const pointer = new T.Vector2();
  const origin = new T.Vector3();
  const projected = new T.Vector3();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const width = () => Math.max(1, canvas.clientWidth);
  const heightPx = () => Math.max(1, canvas.clientHeight);
  // Raster cost grows quadratically on ultra-wide and high-DPI displays.
  // Start at native CSS resolution, then spend more pixels only on fast devices.
  const maximumScale = () =>
    Math.min(window.devicePixelRatio, 1.6, Math.sqrt(2_400_000 / (width() * heightPx())));
  let scale = Math.min(maximumScale(), 1);
  let dirty = true;
  let resizePending = true;
  function resize() {
    view.resize(width(), heightPx());
    dirty = true;
    scale = Math.min(maximumScale(), scale);
    resizePending = true;
  }
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  function pick(x: number, y: number) {
    if (!village) return;
    const box = canvas.getBoundingClientRect();
    pointer.set((2 * (x - box.left)) / box.width - 1, 1 - (2 * (y - box.top)) / box.height);
    ray.setFromCamera(pointer, view.camera);
    const targets = [residents, ...village.objects.values(), ...surfaces, village.dock];
    for (const hit of ray.intersectObjects(targets, true)) {
      let node: T.Object3D | null = hit.object,
        visible = true,
        id = '';
      while (node) {
        if (!node.visible) {
          visible = false;
          break;
        }
        if (node.userData.target) id = node.userData.target;
        node = node.parent;
      }
      if (!visible || id === state.me()) continue;
      if (id) state.aim(id);
      else {
        const p = { x: hit.point.x, z: hit.point.z };
        const near = state.world.scene?.sites.find(
          (site) => distance(p, site.point) < site.radius + 0.28
        );
        state.aim(near?.id ?? p);
      }
      return;
    }
  }
  const controls = new Controls(
    view,
    { enabled: state.active, pick, interact: state.interact, move: state.move, panel: state.panel },
    canvas
  );

  function sync(data: Scene) {
    if (!village) {
      groves(scene, data.trees);
      village = settlement(scene, data.sites);
      for (const [id, object] of village.objects) object.userData.target = id;
    }
    for (const actor of data.actors) {
      if (figures.has(actor.id)) continue;
      const avatar = character(residents, actor);
      avatar.root.userData.target = actor.id;
      figures.set(actor.id, avatar);
    }
    for (const [id, figure] of figures) {
      if (!data.actors.some((item) => item.id === id)) {
        figures.delete(id);
        release(figure.root);
      }
    }
  }

  function project(data: Scene, now: number, me: string, point?: Point) {
    const labels: Marker[] = [];
    const heads: Marker[] = [];
    const w = width(),
      h = heightPx();
    function mark(id: string, name: string, p: Point, high: number, person: boolean) {
      projected.set(p.x, height(p.x, p.z) + high, p.z).project(view.camera);
      if (Math.abs(projected.x) > 0.965 || Math.abs(projected.y) > 0.94 || Math.abs(projected.z) > 1)
        return;
      const x = (1 + projected.x) * 0.5 * w,
        y = (1 - projected.y) * 0.5 * h;
      if (!view.overview && (x < 36 || x > w - 36 || y < 61 || y > h - 40) && id !== state.selected())
        return;
      const marker = { id, name, x, y, person, depth: point ? distance(p, point) : 0 };
      if (person && !view.overview) heads.push(marker);
      if (id !== me) labels.push(marker);
    }
    for (const actor of data.actors) {
      mark(actor.id, actor.name, position(actor.route, now), 2.16, true);
    }
    for (const site of data.sites) {
      const d = point ? distance(site.point, point) : Infinity;
      if (site.id === state.selected() || view.overview || d < 5.3)
        mark(site.id, site.name, site.point, site.material === 'wood' ? 2.62 : 1.28, false);
    }
    let player;
    if (view.overview && point) {
      projected.set(...groundPoint(point, 1)).project(view.camera);
      player = { x: (1 + projected.x) * 0.5 * w, y: (1 - projected.y) * 0.5 * h };
    }
    return { labels: layout(labels, w, h, view.overview, state.selected(), player), player, heads };
  }

  const obstacle = new T.Vector3();
  const sight = new T.Vector3();
  function fadeObstructions(data: Scene, me: Point | undefined) {
    if (!village) return;
    if (me) origin.set(...groundPoint(me, 1.1));
    sight.copy(view.camera.position).sub(origin);
    for (const site of data.sites) {
      const node = village.objects.get(site.id)!;
      obstacle.copy(node.position).sub(origin);
      const fraction = obstacle.dot(sight) / sight.lengthSq();
      const high =
        site.id === 'tower' ? 13 : site.id === 'mill' ? 8.6 : site.material === 'wood' ? 5 : 3.6;
      const t = clamp(
        (obstacle.x * sight.x + obstacle.z * sight.z) / (sight.x * sight.x + sight.z * sight.z + 1e-6)
      );
      const gap = Math.hypot(obstacle.x - sight.x * t, obstacle.z - sight.z * t);
      const faded =
        !!me &&
        !view.overview &&
        t > 0 &&
        fraction < 1.35 &&
        gap < site.radius + 0.53 &&
        origin.y + sight.y * t < node.position.y + high;
      if (node.userData.faded === faded) continue;
      node.userData.faded = faded;
      node.traverse((obj) => {
        if (!(obj instanceof T.Mesh)) return;
        if (obj.material instanceof T.ShaderMaterial) {
          // A transparent beam or halo must never occlude the player or write depth.
          obj.material.visible = !faded;
          return;
        }
        obj.material.transparent = faded;
        obj.material.opacity = faded ? 0.06 : 1;
        obj.material.depthWrite = !faded;
        obj.material.needsUpdate = true;
      });
    }
  }

  let previous = performance.now(),
    t = 0,
    lastSample = 0,
    disposed = false;
  let projection: Scene | undefined;
  let lastShadow = -Infinity,
    lastRender = -Infinity;
  const lastCamera = new T.Matrix4();
  let entered = 0;
  let constrained = false;
  let lastFocus = '';
  let frames = 0,
    started = 0;
  const frame = (ms: number) => {
    if (disposed || document.hidden) return;
    if (!state.world.scene) return;
    const dt = clamp((ms - previous) / 1000, 0, 0.12);
    previous = ms;
    t += dt;
    const ambience = reduced.matches ? 0.66 : t;
    const now = state.world.time(),
      data = state.world.scene;
    const me = state.me();
    const hero = state.world.person(me);
    const point = hero ? position(hero.route, now) : undefined;
    if (data && data !== projection) {
      dirty = true;
      sync(data);
      projection = data;
    }
    controls.tick(ms);
    const companion = state.world.point(state.dialogue(), now);
    const zoom = view.frame(point, ambience, dt, reduced.matches, companion);
    entered = !hero ? 0 : reduced.matches ? 1 : Math.min(1, entered + dt * 0.62);
    const phase = daylight(now, entered);
    light(phase, constrained);
    climate.update(ambience, zoom, phase);
    passages(state.world.snapshot, now, ambience);
    if (data && village) {
      village.update(data, state.world.snapshot, now, ambience, phase);
      for (const actor of data.actors)
        figures.get(actor.id)?.update(actor, now, ambience, dt, me === actor.id ? companion : point);
      fadeObstructions(data, point);
      if (ms - lastSample > 50) {
        lastSample = ms;
        state.frame({
          time: now,
          ...(point ? project(data, now, me, point) : { labels: [] }),
          direction: view.yaw,
          overview: view.overview,
          point
        });
      }
    }
    beacon.visible = !!hero && now < hero.route.end;
    if (beacon.visible && hero) {
      const destination = hero.route.points[hero.route.points.length - 1];
      beacon.position.set(...groundPoint(destination, 0.088));
      beacon.scale.setScalar(0.94 + 0.16 * Math.sin(ambience * 5));
    }
    // A still camera in reduced-motion mode needs no extra draws. Projection
    // and input continue above, so an idle scene cannot freeze the HUD.
    const focus = state.dialogue();
    const moving = data.actors.some((actor) => actor.route.end >= now - 280);
    const stationary =
      !dirty && !moving && lastFocus === focus && lastCamera.equals(view.camera.matrixWorld);
    if (stationary && reduced.matches && ms - lastRender < 1000) return;
    if (stationary && focus && ms - lastRender < (constrained ? 180 : 60)) return;
    if (pacing && !pacing.ready()) return;
    // Resizing a canvas erases its pixels. Keep the last frame on screen
    // until the GPU is ready to draw its replacement.
    if (resizePending) {
      renderer.setDrawingBufferSize(width(), heightPx(), scale);
      resizePending = false;
    }
    lastCamera.copy(view.camera.matrixWorld);
    lastFocus = focus;
    lastRender = ms;
    // Slow devices should never spend a full second drawing distant shadows
    // while two players are exchanging messages.
    const shadowPeriod = constrained ? (moving ? 380 : 900) : moving ? 55 : 160;
    if ((!constrained && dirty) || ms - lastShadow >= shadowPeriod) {
      renderer.shadowMap.needsUpdate = true;
      lastShadow = ms;
    }
    dirty = false;
    renderer.render(scene, view.camera);
    if (constrained) pacing?.submitted();
    if (!started) started = ms;
    if (stationary && (reduced.matches || focus)) {
      frames = 0;
      started = 0;
    } else if (++frames >= 35 || ms - started > 1200) {
      const mean = (ms - started) / frames;
      // Separate thresholds prevent repeated render target allocation.
      if (mean > 90) constrained = true;
      else if (mean < 24) constrained = false;
      let next = scale;
      if (mean > 80) next = Math.max(0.6, scale * 0.75);
      else if (mean > 38) next = Math.max(0.6, scale * 0.87);
      else if (mean < 20) next = Math.min(maximumScale(), scale * 1.15);
      if (Math.abs(next - scale) > 0.04) {
        scale = next;
        resize();
      }
      started = 0;
      frames = 0;
    }
  };
  const fail = () => state.fail();
  canvas.addEventListener('webglcontextlost', fail);
  renderer.setAnimationLoop(frame);
  return {
    view,
    controls,
    dispose() {
      disposed = true;
      renderer.setAnimationLoop(null);
      canvas.removeEventListener('webglcontextlost', fail);
      controls.release();
      observer.disconnect();
      pacing?.release();
      release(scene);
      renderer.dispose();
    }
  };
}
