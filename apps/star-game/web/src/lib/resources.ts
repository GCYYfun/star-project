import type { Scene, Site } from './world.svelte';

/** Only the World advances replenishment. A countdown is a hint, never a reservation. */
export function secondsUntilReady(scene: Scene, id: string, time: number): number {
  const remaining = (scene.ready[id] ?? 0) - Math.max(time, scene.now);
  return Math.max(0, Math.ceil(remaining / 1000));
}

/** Offer a nearby source of the same material without sending the player across the strait. */
export function alternative(scene: Scene, site: Site, time: number): Site | undefined {
  if (!site.material || !secondsUntilReady(scene, site.id, time)) return;
  let nearest: Site | undefined;
  let best = Infinity;
  for (const other of scene.sites) {
    if (other.material !== site.material || other.north !== site.north || other.id === site.id) continue;
    if (secondsUntilReady(scene, other.id, time)) continue;
    const distance = Math.hypot(site.point.x - other.point.x, site.point.z - other.point.z);
    if (distance < best) {
      nearest = other;
      best = distance;
    }
  }
  return nearest;
}
