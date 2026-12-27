import variant from '@jitl/quickjs-singlefile-browser-release-sync';
import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core';
import { limits, validText } from '../protocol.js';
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
  return function project(x,y,z){
    if(Array.isArray(x)) [x,y,z]=x;
    const right=u*x-v*y, back=v*x+u*y;
    return [cx+scale*right,cy-scale*(a*z+b*back),b*z-a*back];
  };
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
export async function runProgram({ source, state, event }: ProgramRequest) {
  if (!validText(source, limits.program) || !validText(state, 16384)) throw new Error('Program limit');
  const module = await engine;
  const vm = module.newContext();
  try {
    vm.runtime.setMemoryLimit(6 * 1024 * 1024);
    vm.runtime.setMaxStackSize(192 * 1024);
    const deadline = performance.now() + 60;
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
