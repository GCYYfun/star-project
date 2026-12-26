import type { MetalFxInstance, MaskFn } from '../engines/metal-fx/engine/renderer/core.js';
import { setGlowCallback } from '../engines/metal-fx/engine/renderer/loop.js';
import { updateGlow, type GlowOptions } from '../engines/metal-fx/engine/glow/glow.js';

export const lights = new WeakMap<
  MetalFxInstance,
  { handles: Parameters<typeof updateGlow>[0]; theme: 'light' | 'dark' }
>();
setGlowCallback((instance, now) => {
  const light = lights.get(instance);
  if (!light) return false;
  return updateGlow(light.handles, instance, now, instance.opacityMul * instance.glowGain, light.theme);
});
export function glowMaskData(
  w: number,
  h: number,
  mask?: MaskFn
): Pick<GlowOptions, 'samplePoints' | 'maskDataUrl'> {
  if (!mask) return {};
  const dpr = window.devicePixelRatio || 1;
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * dpr));
  c.height = Math.max(1, Math.round(h * dpr));
  const g = c.getContext('2d');
  if (!g) return {};
  g.fillStyle = '#fff';
  mask(g, c.width, c.height, dpr);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  const pts: Array<{ x: number; y: number }> = [];
  const step = Math.max(1, Math.round(2 * dpr)); // ~2 CSS px grid
  for (let y = step >> 1; y < c.height; y += step) {
    for (let x = step >> 1; x < c.width; x += step) {
      if (d[(y * c.width + x) * 4 + 3] > 128) pts.push({ x: x / dpr, y: y / dpr });
    }
  }
  return { samplePoints: pts, maskDataUrl: c.toDataURL('image/png') };
}
