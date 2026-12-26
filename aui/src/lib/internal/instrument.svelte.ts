import type { HTMLCanvasAttributes } from 'svelte/elements';
import { appearance, type Theme } from './environment.svelte.js';
import { canvasMotion, tau, type Playback } from './motion.svelte.js';

export interface InstrumentProps extends Omit<HTMLCanvasAttributes, 'style'>, Playback {
  theme?: Theme;
  style?: string;
}

export function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, tau);
  ctx.fill();
}

export function instrument(
  canvas: () => HTMLCanvasElement | undefined,
  config: () => Playback & { theme: Theme },
  draw: (ctx: CanvasRenderingContext2D, time: number, ink: string, paper: string) => void
) {
  const mode = appearance(canvas, () => config().theme);
  canvasMotion(canvas, config, (ctx, { width, height, time }) => {
    const scale = Math.min(width / 296, height / 252);
    ctx.translate(width * 0.5, height * 0.5);
    ctx.scale(scale, scale);
    const dark = mode() === 'dark';
    const ink = dark ? '#f2f3f4' : '#181a20',
      paper = dark ? '#101010' : '#f8f8fb';
    ctx.fillStyle = ink;
    ctx.globalAlpha = 0.14;
    ctx.beginPath();
    for (let x = -Math.ceil(width / scale / 24); x <= width / scale / 24; x++) {
      for (let y = -Math.ceil(height / scale / 24); y <= height / scale / 24; y++) {
        ctx.moveTo(x * 12 + 0.75, y * 12);
        ctx.arc(x * 12, y * 12, 0.75, 0, tau);
      }
    }
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '500 8px ui-monospace, monospace';
    draw(ctx, time, ink, paper);
  });
}

export const surface = 'display:block;width:296px;max-width:100%;height:auto;aspect-ratio:296/252;';
