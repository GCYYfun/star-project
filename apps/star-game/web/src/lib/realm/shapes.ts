/** A small mesh builder. Each rigid part becomes one draw call, regardless of its colours. */
import * as T from 'three';

export type V = [number, number, number];
export const tau = Math.PI * 2;
export const white = 0xfff0c8,
  oak = 0x895135,
  cedar = 0xad6b3f,
  dark = 0x4b3740,
  gold = 0xffbc48;
const up = new T.Vector3(0, 1, 0);
const cube = new T.BoxGeometry().toNonIndexed();
const stone = new T.DodecahedronGeometry(0.5);
const sphere = new T.IcosahedronGeometry(0.5, 1);
const vessels = new Map<string, T.BufferGeometry>();
const identity = new T.Quaternion();

export function random(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function group(parent: T.Object3D, x = 0, y = 0, z = 0) {
  const obj = new T.Group();
  obj.position.set(x, y, z);
  parent.add(obj);
  return obj;
}

export function cylinder(sides: number, taper: number) {
  const key = sides + '/' + taper;
  if (!vessels.has(key)) {
    vessels.set(key, new T.CylinderGeometry(taper, 1, 1, sides).toNonIndexed());
  }
  return vessels.get(key)!;
}

export class Shapes {
  private points: number[] = [];
  private colours: number[] = [];
  private brush = new T.Color();
  private vertex = new T.Vector3();
  private orientation = new T.Quaternion();

  private paint(tint: number, count: number) {
    const { r, g, b } = this.brush.setHex(tint);
    for (let i = 0; i < count; i++) this.colours.push(r, g, b);
  }

  private stamp(
    geometry: T.BufferGeometry,
    centre: V,
    size: V,
    tint: number,
    rotation?: V | T.Quaternion
  ) {
    const q =
      rotation instanceof T.Quaternion
        ? rotation
        : rotation
          ? this.orientation.setFromEuler(new T.Euler(...rotation, 'YXZ'))
          : identity;
    const vertices = geometry.getAttribute('position');
    this.paint(tint, vertices.count);
    for (let i = 0; i < vertices.count; i++) {
      const p = this.vertex.fromBufferAttribute(vertices, i);
      p.set(p.x * size[0], p.y * size[1], p.z * size[2]).applyQuaternion(q);
      this.points.push(p.x + centre[0], p.y + centre[1], p.z + centre[2]);
    }
  }

  box(centre: V, size: V, tint: number, rotation?: V) {
    this.stamp(cube, centre, size, tint, rotation);
  }
  rock(centre: V, size: V, tint: number, rotation?: V) {
    this.stamp(stone, centre, size, tint, rotation);
  }
  oval(centre: V, size: V, tint: number, rotation?: V) {
    this.stamp(sphere, centre, size, tint, rotation);
  }
  /** Dimensions are base radius, height and top/base ratio. */
  post(centre: V, r: number, h: number, tint: number, taper = 1, sides = 8, rotation?: V) {
    this.stamp(cylinder(sides, taper), centre, [r, h, r], tint, rotation);
  }
  beam(a: V, b: V, radius: number, tint: number, taper = 1, sides = 6) {
    const d = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const length = d.length();
    const q = this.orientation.setFromUnitVectors(up, d.normalize());
    this.stamp(
      cylinder(sides, taper),
      [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
      [radius, length, radius],
      tint,
      q
    );
  }
  triangle(a: V, b: V, c: V, tint: number) {
    this.points.push(...a, ...b, ...c);
    this.paint(tint, 3);
  }
  quad(a: V, b: V, c: V, d: V, tint: number) {
    this.triangle(a, b, c, tint);
    this.triangle(a, c, d, tint);
  }

  finish(parent: T.Object3D, options: { lit?: boolean; shadow?: boolean; twoSided?: boolean } = {}) {
    const { lit = true, shadow = true, twoSided = false } = options;
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(this.points, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(this.colours, 3));
    if (lit) geo.computeVertexNormals();
    const style = { vertexColors: true, side: twoSided ? T.DoubleSide : T.FrontSide };
    const mat = lit ? new T.MeshLambertMaterial(style) : new T.MeshBasicMaterial(style);
    const mesh = new T.Mesh(geo, mat);
    mesh.castShadow = lit && shadow;
    mesh.receiveShadow = lit;
    parent.add(mesh);
    return mesh;
  }
}

export function release(root: T.Object3D) {
  const materials = new Set<T.Material>();
  const geometries = new Set<T.BufferGeometry>();
  root.traverse((obj) => {
    if (obj instanceof T.Mesh || obj instanceof T.Points || obj instanceof T.Line) {
      geometries.add(obj.geometry);
      if (Array.isArray(obj.material)) obj.material.forEach((m) => materials.add(m));
      else materials.add(obj.material);
    }
    if (obj instanceof T.DirectionalLight) obj.shadow.dispose();
  });
  for (const geo of geometries) geo.dispose();
  for (const mat of materials) mat.dispose();
  root.removeFromParent();
}
