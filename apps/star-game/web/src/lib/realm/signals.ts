import * as T from 'three';
import type { Daylight } from './daylight';
import { Shapes, dark, gold } from './shapes';

// The beam is visible in mist only. Its intensity does not affect the terrain,
// and its far end fades out before clipping into the distant cliffs.
function lighthouse() {
  const mesh = new T.CylinderGeometry(2.9, 0.38, 32, 18, 1, true);
  mesh.translate(0, 16, 0);
  mesh.rotateX(Math.PI * 0.54);
  const beam = new T.Mesh(
    mesh,
    new T.ShaderMaterial({
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      side: T.DoubleSide,
      uniforms: { power: { value: 0 } },
      vertexShader: `
        varying float range;
        void main() {
          range=uv.y;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader: `
        varying float range;
        uniform float power;
        void main() {
          float fade=(1.-range)*(1.-range);
          gl_FragColor=vec4(1.,.84,.56,.23*power*fade);
        }`
    })
  );
  // Decorative light volumes cannot become movement targets.
  beam.raycast = () => {};
  beam.position.y = 10.54;
  return beam;
}

function halo(size: number, color: number) {
  const material = new T.ShaderMaterial({
    uniforms: { power: { value: 0 }, tint: { value: new T.Color(color) } },
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    vertexShader: `
      varying vec2 offset;
      void main() {
        offset=uv*2.-1.;
        vec4 centre=modelViewMatrix*vec4(0.,0.,0.,1.);
        gl_Position=projectionMatrix*(centre+vec4(position.xy,0.,0.));
      }`,
    fragmentShader: `
      varying vec2 offset;
      uniform vec3 tint;
      uniform float power;
      void main() {
        float r=length(offset);
        gl_FragColor=vec4(tint,power*max(0.,exp(-4.*r)-.019));
      }`
  });
  const glow = new T.Mesh(new T.PlaneGeometry(size, size), material);
  glow.raycast = () => {};
  return glow;
}

/** Fixed lights share the island clock. Each project controls its own visibility. */
export function signals(parent: T.Object3D, sites: Map<string, T.Group>, beacon: T.Mesh) {
  const tower = sites.get('tower')!;
  const camp = sites.get('camp')!;
  const beam = lighthouse();
  const lantern = halo(11, 0xffc864);
  lantern.position.y = beam.position.y;
  tower.add(beam, lantern);

  const glimmer = halo(7, 0x5afff2);
  beacon.add(glimmer);
  const fire = new T.PointLight(0xff913e, 0, 8, 1.6);
  fire.position.y = 1.38;
  camp.add(fire);
  const flames = halo(5, 0xff9343);
  flames.position.y = 0.97;
  camp.add(flames);

  const frame = new Shapes(),
    lamps = new Shapes();
  for (const x of [-1.74, 1.74]) {
    for (const z of [13.12, 16.8, 20.48]) {
      frame.post([x, 1.57, z], 0.14, 0.09, dark);
      frame.post([x, 1.98, z], 0.18, 0.16, gold, 0.1);
      lamps.post([x, 1.76, z], 0.101, 0.33, 0xffcf62);
    }
  }
  frame.finish(parent);
  const path = lamps.finish(parent, { lit: false });

  return (lit: boolean, t: number, phase: Daylight) => {
    const lights = phase.moon + 0.6 * phase.twilight;
    const flicker = 1 + 0.053 * Math.sin(t * 11.7) + 0.036 * Math.sin(t * 3.3);
    fire.intensity = 17 * lights * flicker;
    flames.visible = glimmer.visible = lights > 0;
    flames.material.uniforms.power.value = 0.8 * lights * flicker;
    glimmer.material.uniforms.power.value = 1.24 * lights;
    beam.visible = lantern.visible = lit && lights > 0;
    beam.rotation.y = 0.42 * t;
    beam.material.uniforms.power.value = lights;
    lantern.material.uniforms.power.value = 1.5 * lights;
    path.material.color.setScalar(0.43 + lights * 1.2);
  };
}
