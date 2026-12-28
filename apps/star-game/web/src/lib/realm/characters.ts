import * as T from 'three';
import type { Actor, Point } from '../world.svelte';
import { distance, position } from '../world.svelte';
import { dark, gold, group, oak, Shapes, white } from './shapes';
import { height } from './terrain';

type Costume = { coat: number; trim: number; scarf: number; hair: number; skin: number };
const keeper: Costume = {
  coat: 0x27496a,
  trim: 0x172f4d,
  scarf: 0xeca735,
  hair: 0xd6d1bf,
  skin: 0xca8c64
};
const ferryman: Costume = {
  coat: 0x30877c,
  trim: 0x234959,
  scarf: 0xac412b,
  hair: 0x432e2b,
  skin: 0xb67950
};
const traveller: Costume = {
  coat: 0x2d74a5,
  trim: 0x204568,
  scarf: 0xeb5336,
  hair: 0x593833,
  skin: 0xf3b785
};
const voyager: Costume = {
  coat: 0xa34631,
  trim: 0x6b3034,
  scarf: 0xffc454,
  hair: 0x442932,
  skin: 0xd69971
};
const boot = 0x523830,
  leather = 0x93542d;

function head(parent: T.Object3D, dress: Costume) {
  const { skin, hair } = dress;
  const s = new Shapes();
  s.oval([0, 0.012, 0.012], [0.567, 0.556, 0.544], skin);
  s.oval([0, 0.129, -0.046], [0.61, 0.519, 0.564], hair);
  for (const sign of [-1, 1]) {
    s.oval([sign * 0.27, -0.018, 0], [0.106, 0.147, 0.092], skin);
    s.oval([sign * 0.11, -0.016, 0.252], [0.052, 0.089, 0.037], 0x332c30);
    s.oval([sign * 0.103, 0.004, 0.273], [0.014, 0.02, 0.011], white);
    s.rock([sign * 0.118, 0.069, 0.248], [0.093, 0.026, 0.032], hair, [0, 0, sign * 0.06]);
    s.rock([sign * 0.221, 0.117, 0.123], [0.136, 0.29, 0.151], hair, [0.14, 0.12, sign * 0.25]);
    s.rock([sign * 0.17, -0.084, 0.188], [0.084, 0.031, 0.045], 0xe38e66);
  }
  s.rock([0, -0.083, 0.271], [0.055, 0.052, 0.068], skin);
  s.box([0, -0.141, 0.238], [0.062, 0.012, 0.02], 0x703f39);
  for (let n = 0; n < 5; n++) {
    s.rock([0.09 * (n - 2), 0.195, 0.187], [0.152, 0.21, 0.179], hair, [0.29, 0, -0.25]);
  }
  if (dress === keeper) {
    s.oval([0, -0.216, 0.085], [0.511, 0.43, 0.388], hair);
    for (const side of [-1, 1])
      s.oval([side * 0.086, -0.118, 0.252], [0.2, 0.089, 0.09], white, [0, 0, side * -0.26]);
    s.post([0, 0.267, -0.04], 0.336, 0.22, keeper.trim, 0.84, 12);
    s.post([0, 0.2, -0.04], 0.35, 0.09, keeper.coat, 1.05, 12);
    s.rock([0, 0.233, 0.305], [0.089, 0.106, 0.049], gold);
  } else if (dress === ferryman) {
    s.post([0, 0.256, 0], 0.53, 0.179, 0xebae52, 0.47, 16);
    s.post([0, 0.407, 0], 0.268, 0.18, 0xf2c266, 0.79, 14);
    s.post([0, 0.358, 0], 0.275, 0.058, dress.scarf, 1, 14);
  } else if (dress === voyager) {
    s.post([0, 0.207, -0.04], 0.38, 0.12, dress.trim, 1.14, 14);
    s.oval([0, 0.298, -0.045], [0.686, 0.352, 0.675], dress.coat);
    s.oval([0, 0.493, -0.073], [0.128, 0.12, 0.126], dress.scarf);
    s.rock([0.126, 0.241, 0.305], [0.104, 0.107, 0.036], gold, [0, 0, 0.74]);
  } else {
    s.oval([0, 0.255, -0.071], [0.647, 0.354, 0.655], 0x22658b, [0.09, 0.22, 0.05]);
    s.post([0, 0.221, -0.047], 0.334, 0.086, dress.trim, 1.046, 14);
    s.post([0, 0.239, -0.046], 0.348, 0.023, gold, 1, 14);
    s.rock([-0.198, 0.21, 0.24], [0.137, 0.088, 0.054], gold, [0, 0.13, 0.34]);
    s.rock([-0.301, 0.373, 0.194], [0.1, 0.364, 0.05], white, [0.1, 0, 0.52]);
    s.rock([-0.343, 0.469, 0.188], [0.075, 0.183, 0.042], 0x75e5cd, [0.12, 0, 0.59]);
  }
  return s.finish(parent);
}

function coat(parent: T.Object3D, dress: Costume) {
  const s = new Shapes();
  s.post([0, 0.103, 0], 0.262, 0.536, dress.coat, 0.78, 12);
  s.post([0, -0.162, 0], 0.27, 0.076, dress.trim, 0.96, 12);
  s.post([0, -0.19, 0], 0.271, 0.02, 0xe1ad52, 1, 12);
  s.post([0, 0.033, 0], 0.257, 0.083, boot, 1, 12);
  s.box([0, 0.032, 0.26], [0.103, 0.073, 0.018], gold);
  s.post([0, 0.385, 0], 0.219, 0.135, dress.scarf, 1.064, 12);
  s.oval([-0.146, 0.372, 0.142], [0.2, 0.119, 0.133], dress.scarf);
  s.box([0.003, 0.199, 0.218], [0.057, 0.426, 0.036], leather, [0.13, 0, 0.81]);
  s.rock([0.127, 0.317, 0.244], [0.08, 0.08, 0.047], gold);
  if (dress === traveller) {
    s.box([0, 0.135, -0.258], [0.412, 0.447, 0.218], leather);
    s.box([0, 0.115, -0.329], [0.43, 0.299, 0.128], 0xbc7035);
    s.box([0, 0.201, -0.407], [0.433, 0.114, 0.031], 0xdf9752);
    s.box([0, 0.161, -0.427], [0.072, 0.131, 0.03], boot);
    s.box([0, 0.161, -0.448], [0.064, 0.056, 0.016], gold);
    s.post([0, 0.334, -0.298], 0.085, 0.533, 0xe8c27c, 1, 10, [0, 0, Math.PI / 2]);
    for (const x of [-0.142, 0.142]) {
      s.post([x, 0.334, -0.298], 0.092, 0.04, boot, 1, 10, [0, 0, Math.PI / 2]);
    }
  } else {
    s.post([0, -0.208, 0.006], 0.288, 0.21, dress.trim, 0.92, 10);
    for (let n = 0; n < 3; n++) s.oval([0, 0.084 + 0.094 * n, 0.239], [0.039, 0.039, 0.032], gold);
  }
  return s.finish(parent);
}

function limb(parent: T.Object3D, dress: Costume, side: number) {
  const thigh = group(parent, 0.128 * side, 0.71, 0);
  const pants = new Shapes();
  pants.post([0, -0.147, 0], 0.112, 0.32, dress.trim, 0.97);
  pants.finish(thigh);
  const shin = group(thigh, 0, -0.314, 0);
  const shoe = new Shapes();
  shoe.oval([0, -0.074, 0], [0.215, 0.29, 0.228], dress.trim);
  shoe.post([0, -0.207, 0], 0.115, 0.222, boot, 1.026);
  shoe.post([0, -0.139, 0], 0.124, 0.061, leather);
  shoe.oval([0, -0.302, 0.054], [0.238, 0.19, 0.358], boot);
  shoe.box([0, -0.369, 0.056], [0.216, 0.047, 0.286], dark);
  shoe.finish(shin);
  const shoulder = group(parent, 0.226 * side, 1.113, 0);
  const sleeve = new Shapes();
  sleeve.oval([0, -0.051, 0], [0.236, 0.25, 0.247], dress.coat);
  sleeve.post([0, -0.142, 0], 0.096, 0.235, dress.coat, 1.16);
  sleeve.post([0, -0.224, 0], 0.102, 0.065, dress.trim);
  sleeve.post([0, -0.223, 0], 0.103, 0.017, gold);
  sleeve.finish(shoulder);
  const elbow = group(shoulder, 0, -0.241, 0);
  const hand = new Shapes();
  hand.post([0, -0.107, 0], 0.079, 0.217, dress === ferryman ? dress.skin : leather, 1.06);
  hand.oval([0, -0.251, 0], [0.155, 0.179, 0.17], dress.skin);
  if (dress === keeper && side === 1) {
    hand.beam([0, -0.231, 0], [0, -0.322, 0.214], 0.016, dark);
    hand.post([0, -0.44, 0.207], 0.091, 0.212, 0xffcd53, 0.9, 6);
    hand.post([0, -0.309, 0.207], 0.126, 0.078, boot, 0.62, 6);
    hand.post([0, -0.563, 0.207], 0.106, 0.056, dark, 1, 6);
  }
  hand.finish(elbow);
  return { thigh, shin, shoulder, elbow, side };
}

export function character(parent: T.Object3D, actor: Actor) {
  const root = group(parent);
  const rig = group(root);
  const costume =
    actor.id === 'keeper'
      ? keeper
      : actor.id === 'ferryman'
        ? ferryman
        : actor.role === 'agent'
          ? voyager
          : traveller;
  const body = group(rig, 0, 0.804, 0);
  coat(body, costume);
  const face = group(body, 0, 0.649, 0);
  head(face, costume);
  const limbs = [limb(rig, costume, -1), limb(rig, costume, 1)];
  const ribbon = group(body, -0.17, 0.377, -0.136);
  const fabric = new Shapes();
  fabric.box([-0.087, -0.18, -0.127], [0.128, 0.497, 0.04], costume.scarf, [0.56, 0, -0.39]);
  fabric.box([-0.012, -0.094, -0.17], [0.12, 0.349, 0.04], costume.scarf, [0.78, 0, 0.04]);
  fabric.finish(ribbon);
  root.rotation.y = actor.role === 'agent' ? 0.4 : Math.PI;
  const shade = new T.Mesh(
    new T.CircleGeometry(0.36, 24),
    new T.MeshBasicMaterial({
      color: 0x36282d,
      transparent: true,
      opacity: 0.22,
      depthWrite: false
    })
  );
  shade.rotation.x = -Math.PI / 2;
  shade.position.y = 0.038;
  root.add(shade);
  let stride = 0,
    swing = 0;
  let previous: Point | undefined;
  function update(actor: Actor, now: number, t: number, dt: number, visitor: Point | undefined) {
    const p = position(actor.route, now);
    const length = previous ? distance(previous, p) : 0;
    const moving = actor.route.end > now;
    let facing: number | undefined;
    if (previous && length > 0.0001) facing = Math.atan2(p.x - previous.x, p.z - previous.z);
    else if (!moving && visitor && distance(visitor, p) < 4.6 && distance(visitor, p) > 0.2)
      facing = Math.atan2(visitor.x - p.x, visitor.z - p.z);
    previous = p;
    root.position.set(p.x, height(p.x, p.z) + 0.02, p.z);
    if (facing !== undefined) {
      const delta = facing - root.rotation.y;
      root.rotation.y += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-dt * 12));
    }
    stride += Math.min(0.4, length) * 3.96;
    swing += ((moving ? 1 : 0) - swing) * (1 - Math.exp(-dt * 17));
    const step = Math.sin(stride) * swing;
    const bob = Math.abs(Math.sin(stride + 0.9)) * swing;
    const working = !moving && actor.until > now && /采集|投入|补给/.test(actor.activity);
    rig.position.y = 0.043 * bob;
    rig.rotation.x = swing * 0.108 + (working ? 0.23 + 0.17 * Math.sin(5 * t) : 0);
    body.rotation.y = step * 0.14;
    body.position.y = 0.804 + 0.008 * Math.sin(t * 2.3);
    face.rotation.y = Math.sin(t * 1.24) * 0.079 - step * 0.095;
    face.rotation.x = 0.012 * Math.sin(t * 2.06) - 0.08 * swing;
    ribbon.rotation.x = 0.75 * swing + 0.176 * Math.sin(t * 4);
    for (const { thigh, shin, shoulder, elbow, side } of limbs) {
      thigh.rotation.x = step * 0.68 * side - 0.14 * swing;
      shin.rotation.x = 0.81 * Math.max(0, -Math.cos(stride) * side) * swing;
      shoulder.rotation.z = side * (0.151 + 0.055 * swing);
      shoulder.rotation.x = working ? -0.72 + 0.48 * Math.sin(t * 5) : -step * side * 0.51;
      elbow.rotation.x = -0.19 - 0.48 * swing;
    }
  }
  return { root, update };
}
