import { untrack } from 'svelte';
import { on } from 'svelte/events';
import { stopped } from './motion.svelte.js';

type Phase = 'opening' | 'on' | 'closing' | 'off';

interface BeamTransition {
  element: () => HTMLDivElement;
  active: () => boolean;
  paused: () => boolean | undefined;
  keyframes: 'beam' | 'vb';
  id: string;
  ditherReady?: () => boolean | undefined;
  complete: (active: boolean) => void;
}

/**
 * Follow the wrapper's fade, including custom CSS delays and interruptions.
 * Child animations, a hidden tab or a scroll must never finish a transition.
 */
export function beamTransition(options: BeamTransition) {
  let phase = $state<Phase>(untrack(options.active) ? 'opening' : 'off');
  const shown = $derived(phase === 'opening' || phase === 'on');
  const closing = $derived(phase === 'closing');

  function settle(open: boolean) {
    if (phase !== (open ? 'opening' : 'closing')) return;
    phase = open ? 'on' : 'off';
    untrack(() => options.complete(open));
  }

  $effect(() => {
    if (!options.active() && shown) phase = 'closing';
    // Opening again during a fade-out waits for that fade to finish.
    else if (options.active() && phase === 'off') phase = 'opening';
  });
  $effect(() => {
    const opening = phase === 'opening';
    if (!opening && !closing) return;
    const element = options.element();
    const ready = options.ditherReady?.();
    if (stopped(options.paused())) {
      settle(opening);
      return;
    }
    if (ready !== undefined) {
      // Dither draws directly to canvas. It has a 600 ms entrance and
      // disappears immediately when its driver is removed.
      if (!opening) settle(false);
      else if (ready) {
        const id = setTimeout(() => settle(true), 600);
        return () => clearTimeout(id);
      }
      return;
    }
    const name = options.keyframes + '-fade-' + (opening ? 'in-' : 'out-') + options.id;
    return on(element, 'animationend', (event) => {
      if (event.target === element && event.animationName === name && !event.pseudoElement)
        settle(opening);
    });
  });
  return {
    get active() {
      return shown;
    },
    get fading() {
      return closing;
    }
  };
}
