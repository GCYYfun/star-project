<script module lang="ts">
  import type { InstrumentProps } from './internal/instrument.svelte.js';
  export interface MagneticUIProps extends InstrumentProps {
    /** Pole position normalized to the field. */
    x?: number;
    y?: number;
    /** Clockwise rotation in degrees. */
    angle?: number;
    strength?: number;
    polarity?: 'north' | 'south';
  }
</script>

<script lang="ts">
  import { instrument, surface } from './internal/instrument.svelte.js';
  import { clamp } from './internal/motion.svelte.js';
  let {
    x = 0.5,
    y = 0.5,
    angle = 0,
    strength = 0.75,
    polarity = 'north',
    theme = 'auto',
    paused,
    speed,
    style = '',
    ...attrs
  }: MagneticUIProps = $props();
  let canvas: HTMLCanvasElement;
  instrument(
    () => canvas,
    () => ({ theme, paused, speed }),
    (ctx, time, ink, paper) => {
      const pull = clamp(strength);
      ctx.translate((clamp(x) - 0.5) * 248, (clamp(y) - 0.5) * 206);
      ctx.rotate((angle * Math.PI) / 180);
      ctx.lineCap = 'round';
      ctx.lineWidth = 1.1;
      ctx.setLineDash([0.1, 3.5]);
      for (const side of [-1, 1]) {
        for (let i = 0; i < 8; i++) {
          const span = (20 + 10 * i) * (0.55 + 0.55 * pull);
          const height = span * 0.98;
          ctx.globalAlpha = (0.15 + 0.75 * pull) * (1 - i * 0.098);
          ctx.lineDashOffset = (polarity === 'north' ? 1 : -1) * time * (6 + i * 0.6);
          ctx.beginPath();
          ctx.moveTo(-14, 0);
          ctx.bezierCurveTo(
            -14 - span * 1.16,
            side * height * 0.18,
            -span * 0.78,
            side * height,
            0,
            side * height
          );
          ctx.bezierCurveTo(span * 0.78, side * height, 14 + span * 1.16, side * height * 0.18, 14, 0);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      ctx.setLineDash([]);
      ctx.shadowColor = ink;
      ctx.shadowBlur = 12;
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.roundRect(-21, -8, 42, 16, 12);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.save();
      ctx.clip();
      ctx.fillStyle = paper;
      ctx.globalAlpha = 0.8;
      ctx.fillRect(0, -8, 22, 16);
      ctx.restore();
      ctx.font = '600 8px ui-monospace, monospace';
      ctx.fillStyle = paper;
      ctx.fillText(polarity === 'north' ? 'N' : 'S', -10, 0);
      ctx.fillStyle = ink;
      ctx.fillText(polarity === 'north' ? 'S' : 'N', 10, 0);
    }
  );
</script>

<canvas
  bind:this={canvas}
  role="img"
  aria-label={`磁场，位置 ${Math.round(x * 100)}%, ${Math.round(y * 100)}%`}
  style={surface + style}
  {...attrs}
></canvas>
