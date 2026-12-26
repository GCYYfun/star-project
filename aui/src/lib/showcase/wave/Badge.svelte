<script lang="ts">
  import { BADGE_PAD, dipLevel, drawBadge, loadImages, type BadgeState } from './badge.js';
  let {
    kind,
    size,
    done,
    dip = false,
    quiet = false,
    element = $bindable()
  }: BadgeState & { quiet?: boolean; element?: HTMLSpanElement } = $props();
  let canvas: HTMLCanvasElement;
  const full = $derived(size + 2 * BADGE_PAD);
  const clock = { doneAt: -1, dipAt: -1, level: 1 };

  // Save the last dip before starting the crossfade. The wave also samples
  // this canvas during the hop, so the mark must stay live above its snapshot.
  $effect(() => {
    const now = performance.now();
    clock.level = clock.dipAt >= 0 ? dipLevel(now - clock.dipAt) : 1;
    clock.doneAt = done ? now : -1;
  });
  $effect(() => {
    clock.dipAt = dip ? performance.now() : -1;
  });
  $effect(() => {
    const layer = document.createElement('canvas');
    const abort = new AbortController();
    let frame = 0;
    function schedule() {
      if (!abort.signal.aborted && !frame) frame = requestAnimationFrame(paint);
    }
    const images = loadImages(schedule, abort.signal);
    function paint() {
      frame = 0;
      // The controller reads the last finished badge before the next one
      // is drawn. Register after the parent effect schedules that wave frame.
      if (drawBadge(canvas, layer, images, { kind, size, done, dip }, clock, performance.now(), quiet))
        queueMicrotask(schedule);
    }
    paint();
    return () => {
      abort.abort();
      cancelAnimationFrame(frame);
    };
  });
</script>

<span class="aui-wc-badge-slot" bind:this={element} style:width={size + 'px'} style:height={size + 'px'}>
  <canvas
    bind:this={canvas}
    class="aui-wc-badge-canvas"
    data-dw-live=""
    aria-hidden="true"
    style:left={-BADGE_PAD + 'px'}
    style:top={-BADGE_PAD + 'px'}
    style:width={full + 'px'}
    style:height={full + 'px'}
  ></canvas>
</span>
