import * as T from 'three';
import type { Daylight } from './daylight';
import { palette } from './illumination';
import { Shapes, group, random, tau } from './shapes';

const skyVertex = `
varying vec3 ray;
void main() {
  ray=position;
  gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+position,1.);
}`;
const horizon = `
uniform float twilight;
uniform float moon;
vec3 horizon(vec3 p){
  float high=smoothstep(-.04,.5,p.y);
  vec3 blue=mix(vec3(1.,.89,.70),vec3(.42,.79,.93),smoothstep(-.12,.19,p.y));
  blue=mix(blue,vec3(.19,.54,.83),high);
  float d=length(p-normalize(vec3(-.55,.32,-1.)));
  blue+=vec3(.28,.17,.04)*exp(-d*5.);
  blue=mix(blue,vec3(1.,1.,.91),1.-smoothstep(.055,.059,d));
  vec3 dusk=mix(vec3(1.,.64,.39),vec3(.70,.42,.54),smoothstep(-.03,.24,p.y));
  dusk=mix(dusk,vec3(.26,.25,.50),high);
  float rim=length(p-normalize(vec3(-.55,.12,-1.)));
  dusk+=vec3(.46,.27,.13)*exp(-5.*rim);
  dusk=mix(dusk,vec3(1.,.97,.77),1.-smoothstep(.066,.069,rim));
  vec3 night=mix(vec3(.27,.42,.62),vec3(.065,.115,.29),smoothstep(-.075,.24,p.y));
  night=mix(night,vec3(.031,.05,.17),high);
  float disk=length(p-normalize(vec3(-.46,.245,-1.)));
  night+=vec3(.25,.33,.4)*exp(-disk*7.);
  night=mix(night,vec3(.95,1.,.92),1.-smoothstep(.039,.042,disk));
  return (1.-twilight-moon)*blue+twilight*dusk+moon*night;
}
`;
const skyColour =
  horizon +
  `
varying vec3 ray;
float stars(vec3 p) {
  // Stereographic projection keeps the star field stable as the camera turns.
  vec2 cell=p.xz/(1.+max(0.,p.y))*96.;
  vec2 grid=floor(cell);
  float seed=fract(sin(dot(grid,vec2(155.3,55.71)))*4673.4);
  vec2 offset=fract(vec2(seed*37.,seed*91.))*.6+.2;
  float r=length(fract(cell)-offset);
  float point=1.-smoothstep(.018,.115,r);
  return point*smoothstep(.91,1.,seed)*smoothstep(.03,.22,p.y);
}
void main(){
  vec3 p=normalize(ray);
  vec3 sky=horizon(p);
  if(moon>.0) sky+=moon*stars(p)*vec3(.86,.97,1.);
  gl_FragColor=vec4(sky,1.);
}`;

const waterVertex = `
varying vec3 point;
void main(){
  point=(modelMatrix*vec4(position,1.)).xyz;
  gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
}`;
const waterColour =
  horizon +
  `
uniform float tick;
varying vec3 point;
float random(vec2 n){return fract(sin(dot(n,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){
  vec2 i=floor(p),u=fract(p);
  u=u*u*(3.-2.*u);
  return mix(mix(random(i),random(i+vec2(1.,0.)),u.x),
             mix(random(i+vec2(0.,1.)),random(i+1.),u.x),u.y);
}
void main() {
  vec2 p=point.xz;
  float a=length(p/vec2(22.45,15.38))-1.;
  float b=length((p+vec2(0.,24.))/vec2(7.32,6.25))-1.;
  float coast=min(a*16.,b*6.);
  float ripple=noise(p*vec2(1.12,2.5)+vec2(.3,tick*.28));
  float tide=sin(tick*1.53-p.x*.7)*.09+ripple*.24;
  float depth=smoothstep(.25,7.,coast+tide+noise(p*.5)*1.5);
  vec3 water=mix(vec3(.23,.86,.77),vec3(.055,.51,.72),depth);
  water=mix(water,vec3(.08,.37,.61),smoothstep(9.,40.,coast));
  vec3 dusk=mix(vec3(.33,.67,.65),vec3(.25,.31,.58),depth);
  vec3 night=mix(vec3(.075,.49,.53),vec3(.035,.15,.34),depth);
  night=mix(night,vec3(.025,.085,.23),smoothstep(8.,40.,coast));
  water=water*(1.-twilight-moon)+dusk*twilight+night*moon;
  water+=.045*noise(p*vec2(.5,1.7));
  float stripe=noise(p*vec2(.42,3.6)+vec2(.1,tick*.34))+ripple*.21;
  float view=distance(cameraPosition,point);
  float shimmer=smoothstep(.9,.98,stripe)*(1.-smoothstep(23.,68.,view));
  vec3 eye=normalize(point-cameraPosition);
  float glint=pow(max(0.,dot(eye,normalize(vec3(-.55,-.32,-1.)))),36.);
  vec3 fleck=mix(vec3(.94,1.,.92),vec3(1.,.76,.44),twilight);
  fleck=mix(fleck,vec3(.58,.88,1.),moon);
  water=mix(water,fleck,shimmer*(.42+.55*glint));
  water+=glint*(.13+twilight*vec3(.42,.12,.0)+moon*vec3(.0,.015,.13));
  float foam=1.-smoothstep(.07,.21,abs(coast-.9-tide*2.));
  float ring=1.-smoothstep(.02,.11,abs(coast-1.7-tide*2.4));
  vec3 wash=mix(vec3(.89,1.,.95),vec3(.27,.79,.89),moon);
  water=mix(water,wash,foam*.97+ring*ripple*.6);
  // Only blend towards the sky along shallow rays. The map looks straight down.
  float haze=smoothstep(45.,139.,view)*(1.-smoothstep(.12,.57,-eye.y));
  water=mix(water,horizon(eye),haze);
  gl_FragColor=vec4(water,1.);
}`;

function gull(parent: T.Object3D) {
  const root = group(parent);
  const wings: T.Object3D[] = [];
  for (const side of [-1, 1]) {
    const shape = new Shapes();
    shape.triangle([0, 0, -0.055], [side * 0.25, 0.08, 0], [0, 0, 0.12], 0xfff5db);
    shape.triangle([side * 0.25, 0.08, 0], [side * 0.56, 0.005, -0.115], [0, 0, -0.055], 0xfff5db);
    wings.push(shape.finish(root, { shadow: false, twoSided: true }));
  }
  return { root, wings };
}

export function weather(scene: T.Scene) {
  const rng = random(322);
  const sky = { twilight: { value: 0 }, moon: { value: 0 } };
  const atmosphere = new T.Mesh(
    new T.SphereGeometry(210, 32, 20),
    new T.ShaderMaterial({
      uniforms: sky,
      vertexShader: skyVertex,
      fragmentShader: skyColour,
      depthWrite: false,
      side: T.BackSide
    })
  );
  atmosphere.frustumCulled = false;
  atmosphere.renderOrder = -2;
  scene.add(atmosphere);
  const sea = new T.Mesh(
    new T.PlaneGeometry(390, 390),
    new T.ShaderMaterial({
      uniforms: { ...sky, tick: { value: 0 } },
      vertexShader: waterVertex,
      fragmentShader: waterColour
    })
  );
  sea.rotation.x = -Math.PI / 2;
  scene.add(sea);
  const fog = (scene.fog = new T.Fog(0xbadce3, 32, 99));
  const bluffs = new Shapes();
  const clouds = new Shapes();
  for (let i = 0; i < 38; i++) {
    const t = (tau * i) / 38;
    const d = 53 + rng() * 34;
    const x = Math.cos(t) * d,
      z = Math.sin(t) * d;
    const h = rng() ** 2 * 12 + 2;
    bluffs.post([x, h * 0.5 - 1, z], 10, h + 2, i % 3 ? 0x6297a5 : 0x648d97, 0.19, 7, [0.08, t, 0.18]);
    bluffs.post([x - 5, h * 0.29 - 1, z + 2], 8, h * 0.6 + 2, 0x729b9b, 0.23, 7, [0.05, 0.3, -0.11]);
    if (h > 9) bluffs.rock([x - 2, h * 0.91, z], [5.45, h * 0.26, 5.37], 0x98b0a4, [0.2, 1, -0.23]);
    if (i % 2) continue;
    const a = 65 + rng() * 20,
      level = 7 + rng() * 16;
    for (let j = -2; j < 3; j++) {
      const size = 6 - Math.abs(j) * 1.4 + rng() * 1.7;
      clouds.oval(
        [a * Math.cos(t) + j * 3, level + size * 0.34, a * Math.sin(t)],
        [size * 1.73, size * 0.93, size * 1.36],
        0xfffde9,
        [0.08, rng() * 2, 0.03]
      );
    }
  }
  const cliffs = bluffs.finish(scene, { shadow: false });
  const cloudBank = clouds.finish(scene, { lit: false });
  cloudBank.material.fog = false;
  const mist = palette(fog.color, 0xbadce3, 0xe8a58e, 0x38588c);
  const cloudsTint = palette(cloudBank.material.color, 0xffffff, 0xffbe86, 0x334776);
  const flock = Array.from({ length: 8 }, () => gull(scene));
  return {
    sea,
    update(time: number, distance: number, phase: Daylight) {
      sky.twilight.value = phase.twilight;
      sky.moon.value = phase.moon;
      mist(phase);
      cloudsTint(phase);
      sea.material.uniforms.tick.value = time;
      fog.near = Math.max(31, distance * 1.12);
      fog.far = fog.near + 70;
      cloudBank.rotation.y = time * 0.002;
      cliffs.visible = cloudBank.visible = distance < 73;
      flock.forEach(({ root, wings }, i) => {
        const t = time * (0.115 + i * 0.004) + i * 0.64;
        root.position.set(
          Math.sin(t) * (10 + i),
          6 + i * 0.55 + Math.sin(t * 3) * 0.4,
          Math.cos(t) * (12 + i) - 3
        );
        root.rotation.set(0, t + Math.PI / 2, -0.21);
        wings[0].rotation.z = 0.18 * Math.sin(time * 4 + i) + 0.04;
        wings[1].rotation.z = -wings[0].rotation.z;
      });
    }
  };
}
