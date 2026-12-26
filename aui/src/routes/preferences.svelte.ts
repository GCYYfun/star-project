import { createContext } from 'svelte';
import { prefersReducedMotion } from 'svelte/motion';
import type { Entry } from './catalog.js';

export class Preferences {
  theme = $state<'light' | 'dark'>('dark');
  playback = $state<boolean>();
  paused = $derived(this.playback ?? prefersReducedMotion.current);
  query = $state('');
  kind = $state<Entry['kind'] | 'all'>('all');
}
export const [usePreferences, providePreferences] = createContext<Preferences>();
