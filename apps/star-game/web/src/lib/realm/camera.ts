import * as T from 'three';
import { clamp, type Point } from '../world.svelte';
import { height } from './terrain';

const smooth = (low: number, high: number, x: number) => T.MathUtils.smoothstep(x, low, high);
export class View {
  readonly camera = new T.PerspectiveCamera(50, 1, 0.1, 245);
  yaw = 0;
  pitch = 0.213;
  zoom = 7.8;
  private centre = new T.Vector3();
  private offset = new T.Vector3();
  private target = new T.Vector3();
  private initialized = false;
  private close = 7.8;
  private mapDistance = 62;
  private readonly upright = new T.Vector3(0, 1, 0);
  private readonly island = new T.Vector3(0, 0, -4.7);

  resize(width: number, height: number) {
    if (this.camera.aspect < 0.87 !== width / height < 0.87) this.initialized = false;
    this.camera.aspect = width / height;
    this.camera.fov = this.camera.aspect < 0.86 ? 62 : 50;
    this.camera.updateProjectionMatrix();
    const overview = this.overview;
    this.mapDistance = Math.max(
      62,
      (54 / Math.tan(T.MathUtils.degToRad(this.camera.fov / 2)) / this.camera.aspect) * 0.59
    );
    if (overview) this.zoom = this.mapDistance;
  }
  get overview() {
    return this.zoom >= this.mapDistance * 0.88;
  }
  map(enabled: boolean) {
    if (enabled && !this.overview) this.close = Math.min(11, this.zoom);
    this.zoom = enabled ? this.mapDistance : this.close;
  }
  reset() {
    this.yaw = 0;
    this.pitch = 0.213;
    this.zoom = this.close = 7.8;
  }
  orbit(dx: number, dy: number) {
    this.yaw -= dx * 0.006;
    this.pitch = clamp(this.pitch + dy * 0.005, 0.047, 1.16);
  }
  dolly(factor: number) {
    if (!this.overview && this.zoom < 13) this.close = this.zoom;
    this.zoom = clamp(this.zoom * factor, 3.7, this.mapDistance);
  }
  direction(x: number, z: number): Point {
    const c = Math.cos(this.yaw),
      s = Math.sin(this.yaw);
    return { x: x * c + z * s, z: z * c - x * s };
  }
  frame(
    player: Point | undefined,
    time: number,
    dt: number,
    reduced: boolean,
    companion: Point | undefined
  ) {
    const portrait = this.camera.aspect < 0.87;
    const zoom = this.zoom;
    const mix = smooth(9, this.mapDistance * 0.95, zoom);
    const overhead = smooth(11, this.mapDistance, zoom);
    if (!player) {
      const pan = (reduced ? 0 : Math.sin(time * 0.088)) * 0.135;
      this.target.set(portrait ? -2.9 : -5.1, portrait ? 2.2 : 2.85, portrait ? 0 : 1.9);
      const range = portrait ? 36 : 32;
      const angle = portrait ? 0.342 : 0.375;
      this.offset.set(Math.sin(0.32 + pan), Math.tan(angle), Math.cos(0.32 + pan)).multiplyScalar(range);
    } else if (
      companion &&
      !this.overview &&
      Math.hypot(player.x - companion.x, player.z - companion.z) < 4.6
    ) {
      // A two-shot near the middle of the conversation. Keep both faces above
      // the mobile sheet, or to the left of the desktop dialogue.
      const angle = Math.atan2(player.z - companion.z, companion.x - player.x);
      const flip = Math.cos(this.yaw - angle) < 0 ? Math.PI : 0;
      const yaw = angle + flip;
      const shift = portrait ? 0 : Math.min(1.19, this.camera.aspect * 0.84);
      const span = Math.hypot(player.x - companion.x, player.z - companion.z);
      const range = Math.max(4.85, (span + 1.35) / (this.camera.aspect * (portrait ? 1.01 : 0.68)));
      const ground = (height(player.x, player.z) + height(companion.x, companion.z)) * 0.5;
      const lift = portrait ? 1.1 - range * 0.37 : 1.15;
      this.target.set(
        (player.x + companion.x) * 0.5 + Math.cos(yaw) * shift,
        ground + lift,
        (player.z + companion.z) * 0.5 - Math.sin(yaw) * shift
      );
      this.offset.set(0, portrait ? 2.14 - lift : 1.24, range).applyAxisAngle(this.upright, yaw);
    } else {
      const p = player;
      const ground = height(p.x, p.z);
      this.target.set(p.x, ground + 1.73, p.z);
      this.target.lerp(this.island, overhead);
      const tilt = T.MathUtils.lerp(this.pitch, 1.41, mix);
      const range = zoom;
      this.offset
        .set(0, Math.sin(tilt) * range, Math.cos(tilt) * range)
        .applyAxisAngle(this.upright, this.yaw);
      this.offset.y = Math.max(
        this.offset.y,
        height(this.target.x + this.offset.x, this.target.z + this.offset.z) + 0.61 - this.target.y
      );
    }
    const strength = !this.initialized || reduced ? 1 : 1 - Math.exp(-dt * 10);
    this.centre.lerp(this.target, strength);
    if (this.centre.distanceToSquared(this.target) < 1e-7) this.centre.copy(this.target);
    this.offset.add(this.centre);
    this.camera.position.lerp(this.offset, strength);
    if (this.camera.position.distanceToSquared(this.offset) < 1e-7) {
      this.camera.position.copy(this.offset);
    }
    this.camera.lookAt(this.centre);
    this.camera.updateMatrixWorld();
    this.initialized = true;
    return this.camera.position.distanceTo(this.centre);
  }
}
