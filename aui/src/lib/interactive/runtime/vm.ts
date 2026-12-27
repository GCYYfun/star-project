import variant from '@jitl/quickjs-singlefile-browser-release-sync';
import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core';
import { limits, validText } from '../protocol/wire.js';
import { decodeScene, type ProgramRequest } from './scene.js';

// This string is interpreted entirely inside QuickJS. There are no native
// bindings, module loader, shared browser globals or callbacks into the host.
const prelude = String.raw`
const W=480, H=300, commands=[];
let running=false;
function animate(){ running=true; }
function unit(v){
  const length=Math.hypot(...v);
  return v.map(n=>length ? n/length : 0);
}
// A right-handed orthographic camera. Depth increases toward the viewer.
function orbit(cx=240,cy=150,scale=100,yaw=-0.5,pitch=0.36){
  const view=s._view??={yaw,pitch};
  if(e.type==="drag"){
    view.yaw+=e.dx*0.012;
    view.pitch=Math.max(-1.54,Math.min(1.54,view.pitch+e.dy*0.012));
  }
  const u=Math.cos(view.yaw), v=Math.sin(view.yaw);
  const a=Math.cos(view.pitch), b=Math.sin(view.pitch);
  function project(x,y,z){
    if(Array.isArray(x)) [x,y,z]=x;
    const right=u*x-v*y, back=v*x+u*y;
    return [cx+scale*right,cy-scale*(a*z+b*back),b*z-a*back];
  }
  // Composable world-space primitives use the same transform and the same
  // validated drawing budget as hand-written paths.
  project.axes=(length=1.12,labels=['x','y','z'])=>{
    for(let i=0;i<3;i++){
      const axis=[0,0,0]; axis[i]=length;
      const [x,y]=project(axis), [u,v]=project(axis.map(n=>-n));
      arrow(u,v,x,y,'muted',1.1);
      if(labels?.[i]){
        const [a,b]=project(axis.map(n=>n*1.12));
        text(a,b,labels[i],'ink',13);
      }
    }
  };
  project.ring=(normal=[0,0,1],radius=1,color='grid',width=1,center=[0,0,0])=>{
    const cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x];
    const n=unit(normal);
    const i=unit(cross(n,Math.abs(n[2])<.9?[0,0,1]:[0,1,0]));
    const j=cross(n,i);
    poly(Array.from({length:73},(_,k)=>{
      const t=k*Math.PI/36;
      return project(center.map((c,r)=>c+radius*(i[r]*Math.cos(t)+j[r]*Math.sin(t))));
    }),color,width);
  };
  project.box=(size=[1,1,1],center=[0,0,0],color='muted')=>{
    const vertices=Array.from({length:8},(_,k)=>project(center.map((c,i)=>c+((k>>i&1)-.5)*size[i])));
    for(let k=0;k<8;k++)for(let i=0;i<3;i++)if(!(k>>i&1))
      poly([vertices[k],vertices[k | (1<<i)]],color,1.25);
  };
  project.ellipsoid=(radii=[1,1,1],center=[0,0,0],color='muted')=>{
    const r=typeof radii==='number'?[radii,radii,radii]:radii;
    const curve=(fn,stroke,w)=>poly(Array.from({length:73},(_,k)=>{
      const t=k*Math.PI/36;
      const p=fn(Math.cos(t),Math.sin(t));
      return project(center.map((c,i)=>c+r[i]*p[i]));
    }),stroke,w);
    // Map each screen-space normal into the scaled object's support
    // direction. The resulting contour also works for unequal radii.
    curve((x,y)=>unit([r[0]*(u*x-b*v*y),r[1]*(-v*x-b*u*y),-r[2]*a*y]),color,1.45);
    for(const z of [-.5,0,.5]){
      const h=Math.sqrt(1-z*z);
      curve((x,y)=>[x*h,y*h,z],'grid',z===0?1.55:.8);
    }
    for(let k=0;k<4;k++){
      const t=k*Math.PI/4;
      curve((x,y)=>[x*Math.cos(t),x*Math.sin(t),y],'grid',.8);
    }
  };
  project.vector=(v,color='accent',width=3)=>{
    const [x,y]=project(v);
    arrow(cx,cy,x,y,color,width);
  };
  return project;
}
function add(...args){
  if (commands.length>=1024) throw new RangeError();
  commands.push(args);
}
function line(...a){add("line",...a)}
function arrow(...a){add("arrow",...a)}
function circle(...a){add("circle",...a)}
function ellipse(...a){add("ellipse",...a)}
function rect(...a){add("rect",...a)}
function text(...a){add("text",...a)}
function poly(...a){add("poly",...a)}
// Lay out a short process from measured text estimates. Links stop at the
// edges so changing the sequence cannot draw through a node's label.
function flow(labels,y=104,selected=-1,color='blue'){
  if(!Array.isArray(labels)||labels.length>12) throw new RangeError();
  if(!labels.length) return [];
  const unitWidth=t=>Array.from(String(t)).reduce((n,c)=>n+(c.charCodeAt(0)<128 ? .62 : 1),0);
  const units=labels.map(unitWidth);
  const n=labels.length, gap=n>8?12:20;
  const area=440-(n-1)*gap;
  const natural=units.map(w=>Math.max(36,Math.min(108,18*w+24)));
  const sum=natural.reduce((a,b)=>a+b,0);
  const scale=Math.min(1,area/sum);
  const width=natural.map(v=>v*scale);
  const space=n>1?Math.min(42,(440-sum*scale)/(n-1)):0;
  let x=(480-sum*scale-space*(n-1))/2;
  return labels.map((label,i)=>{
    const w=width[i],cx=x+w/2,active=i===selected;
    if(i) arrow(x-space+1,y,x-3,y,'muted',1.5);
    rect(x,y-19,w,38,active?color:'surface',active?'none':color,1.5,7);
    text(cx,y,label,active?'surface':'ink',Math.min(17,Math.max(8,(w-6)/Math.max(1,units[i]))));
    x+=w+space;
    return [cx,y];
  });
}
function meter(label,fraction,color='accent'){add("meter",label,fraction,color)}
// Every offered action is backed by its own transformation. Recompute from
// the same initial value on every edit; only the ordered names persist.
function sequence(id,initial,operations,preset=[]){
  if(typeof id!=='string'||!/^[A-Za-z][A-Za-z0-9_-]{0,38}$/.test(id))throw new TypeError();
  const names=Object.keys(operations);
  if(!names.length || names.length>16 || !names.every(n=>typeof operations[n]==='function'))throw new TypeError();
  const steps=s['_seq_'+id]??=preset.slice();
  if(!Array.isArray(steps)||steps.length>8)throw new RangeError();
  names.forEach((name,i)=>{
    if(button(id+'_'+i,'添加 '+name) && steps.length<8)steps.push(name);
  });
  if(button(id+'_remove','删除末项'))steps.pop();
  if(button(id+'_clear','清空'))steps.length=0;
  const value=steps.reduce((v,n)=>{
    if(!names.includes(n))throw new TypeError();
    return operations[n](v);
  },initial);
  return {steps:steps.slice(),value};
}
function metric(label,value){add("metric",label,value)}
function button(id,label,selected){
  add("button",id,label,selected==null?null:!!selected);
  return e.type==="button" && e.id===id;
}
function slider(id,label,min,max,step,current){
  const value=e.type==="slider" && e.id===id ? e.value : current;
  add("slider",id,label,min,max,step,value);
  return value;
}
`;

// Only bytecode engine startup is reused. A fresh heap for each dispatch
// eliminates cross-event globals, pending jobs and accumulated allocations.
const engine = newQuickJSWASMModuleFromVariant(variant).then((module) => {
  // Trigger the WASM engine's first compilation with trusted code, under
  // the worker startup watchdog. Never charge it to the first input event.
  const warmup = module.newContext();
  try {
    warmup
      .unwrapResult(warmup.evalCode('(()=>{\n' + prelude + '\nreturn JSON.stringify(commands)})()'))
      .dispose();
  } finally {
    warmup.dispose();
  }
  return module;
});
export async function runProgram(request: ProgramRequest) {
  const module = await engine;
  const deadline = performance.now() + 60;
  const next = evaluate(module, request, deadline);
  // A late stage can introduce a control that changes a value drawn earlier
  // in the program. Redraw from the new state without dispatching input twice.
  if (
    request.progressive &&
    request.event.type !== 'render' &&
    request.event.type !== 'init' &&
    next.state !== request.state
  ) {
    return evaluate(module, { ...request, state: next.state, event: { type: 'render' } }, deadline);
  }
  return next;
}

function evaluate(
  module: Awaited<typeof engine>,
  { source, state, event }: ProgramRequest,
  deadline: number
) {
  if (!validText(source, limits.program) || !validText(state, 16384)) throw new Error('Program limit');
  const vm = module.newContext();
  try {
    vm.runtime.setMemoryLimit(6 * 1024 * 1024);
    vm.runtime.setMaxStackSize(192 * 1024);
    vm.runtime.setInterruptHandler(() => performance.now() > deadline);
    const script =
      '((s,e)=>{\n"use strict";\n' +
      prelude +
      '\n(()=>{\n' +
      source +
      '\n})();\n' +
      'return JSON.stringify({state:JSON.stringify(s),commands,animate:running});' +
      '})(JSON.parse(' +
      JSON.stringify(state) +
      '),' +
      JSON.stringify(event) +
      ')';
    const result = vm.evalCode(script, 'scene.js', { type: 'global' });
    if (result.error) {
      result.error.dispose();
      throw new Error('Program failed');
    }
    try {
      if (vm.typeof(result.value) !== 'string') throw new Error('Invalid scene');
      return decodeScene(vm.getString(result.value));
    } finally {
      result.value.dispose();
    }
  } finally {
    vm.dispose();
  }
}
