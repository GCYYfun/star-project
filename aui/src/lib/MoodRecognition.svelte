<script module lang="ts">
  import type { InstrumentProps } from './internal/instrument.svelte.js';
  export type Mood = 'neutral' | 'lost' | 'confused' | 'away' | 'frustrated';
  export interface MoodRecognitionProps extends InstrumentProps {
    x?: number;
    y?: number;
    mood?: Mood;
    score?: number;
    /** Optional scores supplied by the host, one per non-neutral state. */
    scores?: Partial<Record<Exclude<Mood, 'neutral'>, number>>;
  }
</script>

<script lang="ts">
  import { instrument, surface } from './internal/instrument.svelte.js';
  import { clamp } from './internal/motion.svelte.js';
  let {
    x = 0.37,
    y = 0.56,
    mood = 'neutral',
    score = 0.03,
    scores,
    paused,
    speed,
    theme = 'auto',
    style = '',
    ...attrs
  }: MoodRecognitionProps = $props();
  let canvas: HTMLCanvasElement;
  const states = ['lost', 'confused', 'away', 'frustrated'] as const;
  instrument(
    () => canvas,
    () => ({ theme, paused, speed }),
    (ctx, time, ink, paper) => {
      const cx = clamp(x) * 250 - 125,
        cy = clamp(y) * 204 - 102;
      const sign = cx > 0 ? -1 : 1,
        up = cy < -40 ? 1 : -1;
      const color = score >= 0.65 ? (mood === 'frustrated' ? '#ff7258' : '#f0b43a') : ink;
      ctx.translate(cx, cy);
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.72 + 0.22 * Math.sin(time * 3.4);
      for (const dx of [-1, 1])
        for (const dy of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(dx * 11, dy * 18);
          ctx.lineTo(dx * 18, dy * 18);
          ctx.lineTo(dx * 18, dy * 11);
          ctx.stroke();
        }
      ctx.beginPath();
      ctx.moveTo(sign * 18, up * 18);
      ctx.lineTo(sign * 31, up * 31);
      ctx.lineTo(sign * 43, up * 31);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.moveTo(-3, -5);
      ctx.lineTo(-2, 9);
      ctx.lineTo(1, 6);
      ctx.lineTo(5, 11);
      ctx.lineTo(7, 9);
      ctx.lineTo(4, 4);
      ctx.lineTo(9, 4);
      ctx.closePath();
      ctx.fill();
      const text = mood.toUpperCase() + '–' + clamp(score).toFixed(2);
      ctx.font = '600 10px ui-monospace, monospace';
      const tw = Math.ceil(ctx.measureText(text).width) + 24;
      const left = sign > 0 ? 28 : -tw - 28;
      ctx.translate(left, up > 0 ? 40 : -65);
      ctx.fillRect(0, 0, tw, 16);
      ctx.fillStyle = ctx.strokeStyle = paper;
      ctx.strokeRect(5.5, 5.5, 5, 5);
      ctx.textAlign = 'left';
      ctx.fillText(text, 15, 8.5);
      ctx.font = '500 8px ui-monospace, monospace';
      ctx.fillStyle = ink;
      ctx.globalAlpha = 0.78;
      ctx.fillText('X ' + clamp(x).toFixed(3) + '   Y ' + clamp(y).toFixed(3), 1, 23);
      if (scores) {
        const probs = states
          .map(
            (key) =>
              key[0].toUpperCase() +
              clamp(scores[key] ?? 0)
                .toFixed(2)
                .replace(/^0/, '')
          )
          .join(' ');
        ctx.fillText(probs, 1, 34);
      }
    }
  );
</script>

<canvas
  bind:this={canvas}
  role="img"
  aria-label={`${mood} ${Math.round(clamp(score) * 100)}%`}
  style={surface + style}
  {...attrs}
></canvas>
