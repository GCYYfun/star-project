import { createContext } from 'svelte';
import { prefersReducedMotion } from 'svelte/motion';
import type { Family } from './catalog.js';

export class Preferences {
  theme = $state<'light' | 'dark'>('dark');
  playback = $state<boolean>();
  paused = $derived(this.playback ?? prefersReducedMotion.current);
  query = $state('');
  kind = $state<Family['kind'] | 'all'>('all');
}
export const [usePreferences, providePreferences] = createContext<Preferences>();
