import { createContext } from 'svelte';
import type { ObserveEngine } from '../engines/liquid-gooey/observer.js';
import type { ImageMeltEntry } from '../engines/liquid-gooey/imageMelt.js';

interface LiquidContext {
  readonly group: HTMLDivElement | undefined;
  readonly portal: SVGGElement;
  readonly overlay: SVGGElement;
  readonly paused: boolean;
  readonly engine: ObserveEngine;
  register(item: ImageMeltEntry): () => void;
}
export const [useLiquid, provideLiquid] = createContext<LiquidContext>();
