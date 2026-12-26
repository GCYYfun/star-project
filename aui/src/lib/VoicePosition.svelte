<script module lang="ts">
  import type { InstrumentProps } from './internal/instrument.svelte.js';
  export interface VoicePositionProps extends InstrumentProps {
    /** Degrees from straight ahead, -90 on the left through 90 on the right. */
    angle?: number;
    /** Distance from the receiver in meters. */
    distance?: number;
    level?: number;
  }
</script>

<script lang="ts">
  import { dot, instrument, surface } from './internal/instrument.svelte.js';
  import { clamp } from './internal/motion.svelte.js';
  let {
    angle = 58,
    distance = 1,
    level = 0.65,
    theme = 'auto',
    paused,
    speed,
    style = '',
    ...attrs
  }: VoicePositionProps = $props();
  let canvas: HTMLCanvasElement;
  instrument(
    () => canvas,
    () => ({ theme, paused, speed }),
    (ctx, time, ink, paper) => {
      ctx.translate(0, 53);
      ctx.font = '500 9px ui-monospace, monospace';
      for (let i = 0; i <= 60; i++) {
        const theta = (Math.PI * i) / 60,
          major = i % 5 === 0;
        ctx.globalAlpha = major ? 0.7 : 0.25;
        ctx.save();
        ctx.rotate(theta - Math.PI / 2);
        ctx.fillRect(-0.55, -103, 1.1, major ? (i % 15 ? 5 : 9) : 1.7);
        ctx.restore();
      }
      ctx.globalAlpha = 0.86;
      ctx.fillText('F', 0, -119);
      ctx.fillText('L', -115, 3);
      ctx.fillText('R', 115, 3);
      ctx.save();
      const reach = clamp(distance * 78 + 23, 20, 107);
      ctx.rotate((clamp(angle, -90, 90) * Math.PI) / 180);
      ctx.beginPath();
      ctx.setLineDash([1, 4]);
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -reach);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.translate(0, -reach);
      for (let i = 0; i < 5; i++) {
        const progress = (time * 0.74 + i / 5) % 1;
        const radius = 9 + progress * clamp(level) * 55;
        ctx.globalAlpha = 1 - progress;
        for (let j = -4; j <= 4; j++)
          dot(ctx, Math.sin(j * 0.139) * radius, Math.cos(j * 0.139) * radius, 0.78);
      }
      ctx.globalAlpha = 1;
      ctx.shadowColor = ink;
      ctx.shadowBlur = 12;
      dot(ctx, 0, 0, 4);
      ctx.restore();
      ctx.globalAlpha = 1;
      ctx.fillStyle = paper;
      ctx.beginPath();
      ctx.roundRect(-14, -7, 28, 14, 4);
      ctx.fill();
      ctx.globalAlpha = 0.21;
      ctx.stroke();
      ctx.fillStyle = ink;
      ctx.fill();
    }
  );
</script>

<canvas
  bind:this={canvas}
  role="img"
  aria-label={`声源 ${angle}°，距离 ${distance} 米`}
  style={surface + style}
  {...attrs}
></canvas>
