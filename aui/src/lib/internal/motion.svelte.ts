import { prefersReducedMotion } from 'svelte/motion';
import { untrack } from 'svelte';

export type Playback = {
  /** Omit to respect the OS motion preference. Explicit false opts into motion. */
  paused?: boolean;
  speed?: number;
};
export type Surface = Playback & { class?: string; style?: string };
export const clamp = (value: number, min = 0, max = 1) =>
  Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : min;
export const length = (value: number | string) => (typeof value === 'number' ? value + 'px' : value);
export const tau = Math.PI * 2;

export function stopped(paused: boolean | undefined): boolean {
  return paused ?? prefersReducedMotion.current;
}

export type Frame = { time: number; delta: number; width: number; height: number; paused: boolean };

type Sampling = {
  /** Structural changes need a redraw. Live values are read on the next tick. */
  redraw?: () => void;
  intervalMs?: number;
  maxDelta?: number;
  /** The first RAF after subscription starts a new integration interval. */
  resetAfterMount?: boolean;
};

// Time belongs to the instance. Resuming it or re-entering the viewport never
// replays time spent hidden. A false result sleeps until new input or resize.
export function motion<T extends HTMLElement>(
  target: () => T | undefined,
  playback: () => Playback,
  paint: (element: T, frame: Frame) => boolean | void,
  sampling: Sampling = {}
): void {
  const rate = $derived(clamp(playback().speed ?? 1, 0, 20));
  const frozen = $derived(stopped(playback().paused) || rate === 0);
  let time = 0;
  let width = 0,
    height = 0;
  let wake: (() => void) | undefined;
  let visible = true;
  $effect(() => {
    const node = target();
    if (!node) return;
    width = node.clientWidth;
    height = node.clientHeight;
    const resize = new ResizeObserver(([entry]) => {
      const w = entry.target.clientWidth,
        h = entry.target.clientHeight;
      if (w !== width || h !== height) {
        width = w;
        height = h;
        wake?.();
      }
    });
    resize.observe(node);
    const observer = new IntersectionObserver(([entry]) => {
      if (visible === entry.isIntersecting) return;
      visible = entry.isIntersecting;
      wake?.();
    });
    observer.observe(node);
    const sync = () => wake?.();
    document.addEventListener('visibilitychange', sync);
    return () => {
      observer.disconnect();
      resize.disconnect();
      document.removeEventListener('visibilitychange', sync);
    };
  });

  $effect(() => {
    const node = target();
    if (!node) return;
    const speed = rate;
    const paused = frozen;
    sampling.redraw?.();
    width = node.clientWidth;
    height = node.clientHeight;
    let id = 0;
    let last = 0;
    const tick = (now: number) => {
      if (last && now - last < (sampling.intervalMs ?? 0)) {
        id = requestAnimationFrame(tick);
        return;
      }
      const delta = last ? clamp((now - last) / 1000, 0, sampling.maxDelta ?? 0.064) * speed : 0;
      last = now;
      time += delta;
      const draw = () => paint(node, { time, delta, width, height, paused });
      const more = sampling.redraw && !paused ? untrack(draw) : draw();
      if (!paused && visible && !document.hidden && more !== false) id = requestAnimationFrame(tick);
    };
    wake = () => {
      cancelAnimationFrame(id);
      last = 0;
      if (visible && !document.hidden) {
        if (sampling.resetAfterMount && !paused) id = requestAnimationFrame(tick);
        else tick(performance.now());
      }
    };
    // Read visual props synchronously so a paused frame still reflects edits.
    tick(performance.now());
    if (sampling.resetAfterMount) last = 0;
    return () => {
      cancelAnimationFrame(id);
      wake = undefined;
    };
  });
}

export function canvasMotion(
  target: () => HTMLCanvasElement | undefined,
  playback: () => Playback,
  draw: (ctx: CanvasRenderingContext2D, frame: Frame) => boolean | void,
  sampling?: Sampling & { intrinsicSide?: () => number }
): void {
  motion(
    target,
    playback,
    (canvas, frame) => {
      if (!frame.width || !frame.height) return false;
      // The status pills display a 64px preset in a 56px CSS box. Keep
      // its particle sampling resolution independent from presentation.
      const side = sampling?.intrinsicSide?.();
      const width = side ?? frame.width;
      const height = side ?? frame.height;
      const scale = Math.min(window.devicePixelRatio || 1, 2, 2048 / Math.max(width, height));
      const w = Math.max(1, Math.round(width * scale)),
        h = Math.max(1, Math.round(height * scale));
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return false;
      ctx.setTransform(w / width, 0, 0, h / height, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.save();
      const more = draw(ctx, side ? { ...frame, width, height } : frame);
      ctx.restore();
      return more;
    },
    sampling
  );
}
