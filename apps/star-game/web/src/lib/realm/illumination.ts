import * as T from 'three';
import type { Daylight } from './daylight';

/** Interpolate in linear colour space, without allocating colours in the render loop. */
export function palette(target: T.Color, noon: number, sunset: number, midnight: number) {
  const day = new T.Color(noon),
    dusk = new T.Color(sunset),
    night = new T.Color(midnight);
  return ({ sun, twilight, moon }: Daylight) => {
    target.setRGB(
      day.r * sun + dusk.r * twilight + night.r * moon,
      day.g * sun + dusk.g * twilight + night.g * moon,
      day.b * sun + dusk.b * twilight + night.b * moon
    );
  };
}

export function illumination(scene: T.Scene) {
  // Share a single shadow map between sunlight and moonlight. Its footprint
  // includes the ruins across the water, even in the overhead view.
  const key = new T.DirectionalLight();
  key.position.set(-18, 32, 16);
  key.castShadow = true;
  key.shadow.mapSize.set(1536, 1536);
  Object.assign(key.shadow.camera, { left: -32, right: 32, top: 36, bottom: -36, near: 0.5, far: 90 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = -0.00012;
  key.shadow.normalBias = 0.024;
  key.shadow.radius = 2;
  key.target.position.set(0, 0, -4);
  const fill = new T.HemisphereLight();
  scene.add(key, key.target, fill);
  const direct = palette(key.color, 0xffedd0, 0xffad73, 0x95beff);
  const sky = palette(fill.color, 0xfffaf0, 0xffddd9, 0x83aceb);
  const ground = palette(fill.groundColor, 0xd0d0ed, 0xc3a6df, 0x908bcc);
  return (phase: Daylight, constrained: boolean) => {
    const size = constrained ? 768 : 1536;
    if (key.shadow.mapSize.x !== size) {
      key.shadow.map?.dispose();
      key.shadow.map = null;
      key.shadow.mapSize.set(size, size);
      key.shadow.needsUpdate = true;
    }
    direct(phase);
    sky(phase);
    ground(phase);
    key.intensity = 2.41 * phase.sun + 2.08 * phase.twilight + 1.49 * phase.moon;
    fill.intensity = 1.74 - 0.29 * phase.twilight - 0.42 * phase.moon;
  };
}
