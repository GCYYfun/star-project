/**
 * Auto-loop reveal scheduler.
 *
 * Each <ImageGeneration autoReveal> mounts a Cycle that drives the four
 * phases:
 *
 *   idle    -> wait random(min..max) seconds (just shader running)
 *   reveal  -> trigger reveal animation in reveal.ts (preset.revealConfig.duration)
 *   visible -> hold image visible for `revealHoldMs`
 *   hide    -> 300 ms cross-fade back to shader
 *   -> idle
 *
 * Pausing preserves the remaining delay. `onCycle` fires on every phase change so consumers can wire
 * analytics or sync external state.
 */
import { loadImage, pickRandomImage, type RevealState } from './reveal.js';

import type {
  ImageGenerationPhase as CyclePhase,
  ImageGenerationCycleEvent as CycleEvent
} from '../types.js';
export type { CyclePhase, CycleEvent };

export interface CycleOptions {
  reveal: RevealState | null;
  onError?: (src: string, reason: unknown) => void;
  /** Image pool. Random pick per cycle, never same as previous. */
  images: string[];
  /** Random seconds in `idle` phase (shader-only). */
  delayRange: [number, number];
  /**
   * Time the image stays visible after the reveal completes.
   * - `number` — fixed ms.
   * - `[min, max]` — random ms per cycle, re-rolled each reveal.
   */
  holdMs: number | [number, number];
  /** ms cross-fade back to shader. */
  fadeOutMs: number;
  /** Random initial delay seed so multiple cycles don't sync. */
  initialDelayMs?: number;
  /** Cycle event hook. */
  onPhase?: (event: CycleEvent) => void;
  /**
   * Optional callback invoked just before each pick that returns a list of
   * src strings the cycle MUST avoid this round (in addition to its own
   * "no immediate repeat" rule). Use this to coordinate multiple cycles so
   * they never display the same image at the same time. If every candidate
   * is excluded the cycle falls back to the standard random pick.
   */
  excludeSrcs?: () => string[] | Set<string> | null | undefined;
}

export interface Cycle {
  start: () => void;
  stop: () => void;
  /** Replace the `excludeSrcs` callback (or clear it by passing `null`). */
  setExcludeSrcs: (fn: CycleOptions['excludeSrcs'] | null) => void;
  /**
   * Fire a single reveal pass *now*, regardless of whether the cycle is
   * currently auto-running. No-op if a reveal is already in progress
   * (`reveal`/`visible`/`hide` phases).
   *
   * `hold: 'auto'` (default) — runs reveal -> hold (`holdMs`) -> hide
   * automatically. When auto-running this re-enters the auto-loop afterwards;
   * otherwise the cycle returns to a stopped idle state.
   *
   * `hold: 'manual'` — runs reveal then stays in the `visible` phase
   * indefinitely. Call `triggerHide()` to fade out.
   */
  triggerOnce: (opts?: { hold?: 'auto' | 'manual' }) => void;
  /**
   * Manually trigger the hide fade if currently in `reveal` or `visible`
   * phase. No-op otherwise. Useful for "Hide image" buttons that complement
   * a `triggerOnce({ hold: 'manual' })` call.
   */
  triggerHide: () => void;
  /**
   * Dissolve the currently revealed image into a sustained "regenerating"
   * pixel churn: the image breaks into the effect's cell grid, cells pop
   * in/out with the preset's flicker clock, and the shader plays through the
   * gaps (see `RevealState.startBoil`). The cycle returns to a stopped
   * `idle` state so the consumer can end the churn with `triggerOnce()`
   * (reveals the next image over it) or `stop()`. No-op unless currently in
   * `reveal`/`visible`.
   *
   * `autoRevealAfterMs` — when set, the churn ends by itself: after that many
   * ms the cycle fires `triggerOnce({ hold: 'manual' })`, dissolving the next
   * image in over the churn. Any manual `triggerOnce()` / `stop()` before the
   * timer fires cancels it.
   */
  triggerBoil: (opts?: { autoRevealAfterMs?: number }) => void;
  /** Current phase of the cycle. Useful for syncing UI button state. */
  getPhase: () => CyclePhase;
  setPaused: (paused: boolean, explicit?: boolean) => void;
  setImages: (images: string[]) => void;
  setOptions: (
    opts: Partial<Pick<CycleOptions, 'delayRange' | 'holdMs' | 'fadeOutMs' | 'onPhase'>>
  ) => void;
  isRunning: () => boolean;
  dispose: () => void;
}

export function createCycle(opts: CycleOptions): Cycle {
  const settings = { ...opts };
  let phase: CyclePhase = 'idle';
  let current: string | null = null;
  let generation = 0;
  let lastIndex = -1;
  let automatic = false,
    paused = false,
    running = false;
  let explicitPause = false;
  let manualHold = false;
  let pending: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let remaining = 0,
    deadline = 0;

  function random(value: number | [number, number]) {
    if (typeof value === 'number') return Math.max(0, value);
    return Math.max(0, Math.min(...value) + Math.random() * Math.abs(value[0] - value[1]));
  }

  function emit(next: CyclePhase) {
    phase = next;
    settings.onPhase?.({ phase, src: current });
  }

  function cancel() {
    clearTimeout(timer);
    timer = undefined;
    pending = undefined;
  }

  // The remaining delay and an image that decodes while hidden are held until
  // resume. Disposal and a new source both invalidate older async completions.
  function schedule(fn: () => void, ms = 0) {
    cancel();
    pending = fn;
    remaining = ms;
    if (paused) return;
    deadline = performance.now() + ms;
    timer = setTimeout(() => {
      pending = undefined;
      timer = undefined;
      fn();
    }, ms);
  }

  function idle(ms?: number) {
    current = null;
    emit('idle');
    if (automatic && settings.images.length) {
      // Take the same delay sample on the first cycle, even with a fixed
      // start time. It precedes the image selection and particle seeds.
      const wait = random(settings.delayRange) * 1000;
      schedule(() => show(false), ms ?? wait);
    } else running = false;
  }
  function hide() {
    if (paused) return;
    if (phase !== 'reveal' && phase !== 'visible') return;
    generation++;
    emit('hide');
    settings.reveal?.startHide(settings.fadeOutMs);
    schedule(() => {
      settings.reveal?.clear();
      idle();
    }, settings.fadeOutMs);
  }

  function show(manual: boolean) {
    const images = settings.images;
    if (!images.length || phase !== 'idle') return;
    cancel();
    const excluded = new Set(settings.excludeSrcs?.() ?? []);
    const available = images.filter((src) => !excluded.has(src));
    const pool = available.length ? available : images;
    const pick = pickRandomImage(pool, pool.indexOf(images[lastIndex]));
    if (!pick) return;
    lastIndex = images.indexOf(pick.src);
    manualHold = manual;
    const id = ++generation;
    running = true;
    loadImage(pick.src).then(
      (image) => {
        if (id !== generation) return;
        const reveal = () => {
          current = pick.src;
          emit('reveal');
          const complete = () => {
            if (id !== generation) return;
            cancel();
            emit('visible');
            if (!manual) schedule(hide, random(settings.holdMs));
          };
          const r = settings.reveal;
          if (!r) {
            complete();
            return;
          }
          r.startReveal({
            image,
            cssWidth: r.canvas.clientWidth || r.canvas.width,
            cssHeight: r.canvas.clientHeight || r.canvas.height,
            onRevealComplete: complete
          });
        };
        // Enter the reveal in the decode microtask. A zero-delay timer adds
        // a task (and possibly a video frame) on a cached regeneration.
        if (paused) schedule(reveal);
        else reveal();
      },
      (error) => {
        if (id !== generation) return;
        running = false;
        settings.onError?.(pick.src, error);
        if (automatic && images.length > 1)
          schedule(() => show(false), Math.max(500, random(settings.delayRange) * 1000));
      }
    );
  }
  function stop() {
    generation++;
    cancel();
    automatic = running = false;
    phase = 'idle';
    current = null;
    settings.reveal?.clear();
  }

  return {
    start() {
      if (running) return;
      automatic = running = true;
      idle(settings.initialDelayMs ?? Math.random() * 1500);
    },
    stop,
    triggerOnce(options) {
      if (paused) return;
      show(options?.hold === 'manual');
    },
    triggerHide: hide,
    triggerBoil(options) {
      if (phase !== 'reveal' && phase !== 'visible') return;
      generation++;
      cancel();
      automatic = running = false;
      settings.reveal?.startBoil();
      current = null;
      emit('idle');
      if (options?.autoRevealAfterMs != null)
        schedule(() => show(true), Math.max(0, options.autoRevealAfterMs));
    },
    getPhase: () => phase,
    setPaused(next, explicit = false) {
      if (next === paused) return;
      paused = next;
      if (paused) explicitPause = explicit;
      // An offscreen suspension freezes the whole pipeline. Explicit playback
      // pauses follow the public scheduler, which leaves the dissolve on its
      // original wall clock and re-arms the hold/idle timer on resume.
      if (!explicitPause) settings.reveal?.setPaused(paused);
      if (paused && timer !== undefined) {
        clearTimeout(timer);
        remaining = Math.max(0, deadline - performance.now());
        timer = undefined;
      } else if (!paused) {
        if (explicitPause && running && phase === 'visible') {
          if (!manualHold) schedule(hide, Math.min(random(settings.holdMs), 500));
        } else if (explicitPause && running && phase === 'reveal') {
          emit('idle');
          schedule(() => show(false), random(settings.delayRange) * 1000);
        } else if (pending) schedule(pending, remaining);
      }
    },
    setImages(images) {
      const restart = automatic;
      stop();
      settings.images = images.slice();
      lastIndex = -1;
      if (restart) this.start();
    },
    setExcludeSrcs(fn) {
      settings.excludeSrcs = fn ?? undefined;
    },
    setOptions(next) {
      Object.assign(settings, next);
    },
    isRunning: () => running && !paused,
    dispose: stop
  };
}
