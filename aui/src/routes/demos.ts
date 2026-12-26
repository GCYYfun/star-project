import type { Component } from 'svelte';
import type { Settings, Slug } from './catalog.js';

export type DemoProps = {
  slug: Slug;
  settings: Settings;
  paused: boolean;
  mini?: boolean;
  stream?: MediaStream | null;
};
export type DemoComponent = Component<DemoProps>;

// Resolve the same Svelte component during SSR and hydration. A detail page
// only needs its own renderer, even on a cold visit via a shared link.
const demos: Record<Slug, () => Promise<{ default: DemoComponent }>> = {
  'border-beam': () => import('./DemoBeam.svelte'),
  'thinking-orbs': () => import('./DemoOrb.svelte'),
  gooey: () => import('./DemoLiquid.svelte'),
  voice: () => import('./DemoVoice.svelte'),
  'voice-ring': () => import('./DemoRing.svelte'),
  'distortion-waves': () => import('./DemoWave.svelte'),
  'bot-avatars': () => import('./DemoBot.svelte'),
  'liquid-metal': () => import('./DemoMetal.svelte'),
  'image-generation': () => import('./DemoImage.svelte'),
  'magnetic-ui': () => import('./DemoModels.svelte'),
  'voice-position': () => import('./DemoModels.svelte'),
  'mood-recognition': () => import('./DemoModels.svelte')
};

export async function loadDemo(slug: Slug) {
  return (await demos[slug]()).default;
}
