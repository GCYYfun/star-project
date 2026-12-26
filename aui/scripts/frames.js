// Browser fixture only, bundled in memory by compare-frames.mjs.
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { mount, tick, unmount } from 'svelte';
import { ThinkingOrb as OriginalOrb } from '@original/thinking-orbs/src/index.ts';
import { BotAvatar as OriginalBot, botAvatarTypes } from '@original/bot-avatars/src/index.ts';
import {
  VoiceOrb as OriginalVoice,
  VoiceRing as OriginalRing,
  VOICE_ORB_TYPES
} from '@original/voice-ring/src/index.ts';
import ThinkingOrb from '../src/lib/ThinkingOrb.svelte';
import BotAvatar from '../src/lib/BotAvatar.svelte';
import VoiceOrb from '../src/lib/VoiceOrb.svelte';
import VoiceRing from '../src/lib/VoiceRing.svelte';

const states = [
  'working',
  'searching',
  'solving',
  'listening',
  'connecting',
  'weaving',
  'composing',
  'breathing',
  'shaping'
];
const bot = { size: 144, seed: 0.35 };
const groups = {
  ThinkingOrb: [
    OriginalOrb,
    ThinkingOrb,
    states.flatMap((state) => [20, 32, 64].map((size) => ({ state, size })))
  ],
  BotAvatar: [
    OriginalBot,
    BotAvatar,
    [
      ...botAvatarTypes.map((type) => ({ ...bot, type })),
      ...['flat', 'crisp', 'smooth', 'plastic', 'fabric'].map((shading) => ({
        ...bot,
        type: 'clover',
        shading
      }))
    ]
  ],
  VoiceOrb: [OriginalVoice, VoiceOrb, VOICE_ORB_TYPES.map((type) => ({ type, size: 200 }))],
  VoiceRing: [
    OriginalRing,
    VoiceRing,
    ['ring', 'mono'].flatMap((type) =>
      ['idle', 'listening', 'processing', 'speaking'].map((state) => ({
        type,
        size: 200,
        level: 0.5,
        state
      }))
    )
  ]
};

const reference = document.getElementById('reference');
const target = document.getElementById('svelte');
const root = createRoot(reference);
const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));

function pixels(canvas) {
  const { width, height } = canvas;
  const bytes = canvas.getContext('2d').getImageData(0, 0, width, height).data;
  return new Uint32Array(bytes.buffer);
}

window.compareFrames = async (group) => {
  const [Original, Port, cases] = groups[group];
  for (const sample of cases) {
    const props = { theme: 'dark', paused: true, ...sample };
    const key = group + ' ' + JSON.stringify(sample);
    flushSync(() => root.render(createElement(Original, { key, ...props })));
    const instance = mount(Port, { target, props });
    await tick();
    await frame();
    await frame();
    const a = reference.querySelector('canvas'),
      b = target.querySelector('canvas');
    // Fabric textures are built on idle callbacks. The first image on the
    // reference canvas can be a hidden placeholder until the bake finishes.
    const start = performance.now();
    while (Number(getComputedStyle(a).opacity) < 0.999) {
      if (performance.now() - start > 10000) throw new Error(key + ' 原版仍未显示');
      await frame();
    }
    if (a.width !== b.width || a.height !== b.height) throw new Error(key + ' 画布尺寸不同');
    const first = pixels(a),
      second = pixels(b);
    if (!first.some(Boolean)) throw new Error(key + ' 原版画布为空');
    let diff = 0;
    for (let i = 0; i < first.length; i++) if (first[i] !== second[i]) diff++;
    if (diff) throw new Error(key + ' 有 ' + diff + ' 个像素不同');
    await unmount(instance);
  }
  flushSync(() => root.render(null));
  return cases.length;
};
