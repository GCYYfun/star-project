import { freeze, limits, validKey, type UIResources, type UISlot } from './protocol/wire.js';
import { imageSource, slotsValid } from './protocol/validation.js';

export function bindResources(resources: UIResources) {
  const images = new Map<string, string>();
  const intervals = new Map<string, readonly UISlot[]>();
  for (const [key, src] of Object.entries(resources.images ?? {})) {
    if (validKey(key) && imageSource(src)) images.set(key, src);
    if (images.size === limits.declarations) break;
  }
  for (const [key, slots] of Object.entries(resources.intervals ?? {})) {
    if (!validKey(key) || !slotsValid(slots)) continue;
    intervals.set(
      key,
      freeze(slots.map(({ id, label, start, end, detail }) => ({ id, label, start, end, detail })))
    );
    if (intervals.size === limits.declarations) break;
  }
  return { images, intervals };
}
