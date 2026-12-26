import type { DrawConfig } from '../engines/bot-avatars/draw.js';
import {
  bakesPending,
  hurry,
  onLanded,
  stockLights,
  takeMissed,
  warmPlastic
} from '../engines/bot-avatars/plastic.js';

// The rendering engine shares one texture queue. Waiting together prevents
// mixed rows of finished toys and temporary flat silhouettes.
type Entry = { ready: boolean; show: () => void };
const waiting = new Set<Entry>();
function revealReady() {
  if (bakesPending()) return;
  for (const entry of waiting) if (!entry.ready) return;
  for (const entry of [...waiting]) entry.show();
}

export function awaitMaterial(paint: () => void, show: () => void) {
  let disposed = false;
  const entry: Entry = { ready: false, show: finish };
  const off = onLanded(check);
  const timer = setTimeout(finish, 4000);
  function stop() {
    disposed = true;
    waiting.delete(entry);
    off();
    clearTimeout(timer);
    hurry(false);
  }
  function finish() {
    if (disposed) return;
    stop();
    show();
  }
  function check() {
    if (disposed) return;
    takeMissed();
    paint();
    entry.ready = !takeMissed();
    revealReady();
  }
  waiting.add(entry);
  hurry(true);
  check();
  return () => {
    if (!disposed) stop();
    revealReady();
  };
}

// Queue the next material before giving up the current picture. In particular,
// a fabric pile can take several frames on a high-density display.
export function prepareMaterial(config: DrawConfig, deviceSize: number) {
  const key = config.light ?? 295;
  const radians = (angle: number) => (angle * Math.PI) / 180;
  const lights = stockLights(Math.sin(radians(key)), -Math.cos(radians(key)));
  if (config.backLight !== undefined) {
    lights.bx = Math.sin(radians(config.backLight));
    lights.by = -Math.cos(radians(config.backLight));
  }
  if (config.lightFront !== undefined)
    lights.front = radians(Math.min(85, Math.max(0, config.lightFront)));
  warmPlastic(
    config.typeKey ?? 'custom',
    config.path,
    deviceSize,
    config.depth,
    config.shading === 'fabric',
    config.fur,
    key,
    lights
  );
}
