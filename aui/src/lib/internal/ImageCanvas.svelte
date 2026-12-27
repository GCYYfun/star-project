<script lang="ts">
  import Minus from '@lucide/svelte/icons/minus';
  import Plus from '@lucide/svelte/icons/plus';
  import { clamp } from './motion.svelte.js';

  let {
    src,
    name,
    paused,
    direction,
    move,
    fail,
    close
  }: {
    src: string;
    name: string;
    paused: boolean;
    direction: number;
    move?: (step: number) => void;
    fail: () => void;
    close: () => void;
  } = $props();

  let canvas: HTMLDivElement;
  let image: HTMLImageElement;
  const limit = 6;
  let zoom = $state(1);
  let x = $state(0);
  let y = $state(0);
  let swipe = $state(0);
  let dragging = $state(false);
  type Point = { x: number; y: number };
  const points = new Map<number, Point>();
  let start: Point | undefined;

  function constrain(dx: number, dy: number) {
    // Keep the original fitted area covered, even for portraits on a wide display.
    const maxX = (image.clientWidth * (zoom - 1)) / 2;
    const maxY = (image.clientHeight * (zoom - 1)) / 2;
    x = clamp(dx, -maxX, maxX);
    y = clamp(dy, -maxY, maxY);
  }

  // Keep the image point under the pointer (or midpoint of a pinch) in place.
  function scale(value: number, from?: Point, to = from) {
    const next = clamp(value, 1, limit);
    const ratio = next / zoom;
    const rect = canvas.getBoundingClientRect();
    const ox = from ? from.x - rect.left - rect.width / 2 : 0;
    const oy = from ? from.y - rect.top - rect.height / 2 : 0;
    zoom = next;
    swipe = 0;
    constrain(
      x * ratio + ox * (1 - ratio) + (from && to ? to.x - from.x : 0),
      y * ratio + oy * (1 - ratio) + (from && to ? to.y - from.y : 0)
    );
  }

  function step(sign: number) {
    scale(sign === 0 ? 1 : zoom + sign * 0.5);
  }
  export function shortcut(key: string) {
    if (key === '+' || key === '=') step(1);
    else if (key === '-') step(-1);
    else if (key === '0') step(0);
    else return false;
    return true;
  }

  function point(event: MouseEvent) {
    return { x: event.clientX, y: event.clientY };
  }
  function wheel(event: WheelEvent) {
    event.preventDefault();
    const delta = event.deltaY * (event.deltaMode === 0 ? 1 : 16);
    scale(zoom * Math.exp(-clamp(delta, -240, 240) * 0.0025), point(event));
  }

  function down(event: PointerEvent) {
    if (event.button !== 0 || points.size >= 2) return;
    canvas.setPointerCapture(event.pointerId);
    points.set(event.pointerId, point(event));
    start = points.size === 1 ? point(event) : undefined;
    dragging = true;
    swipe = 0;
  }

  function midpoint(a: Point, b: Point) {
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }
  function drag(event: PointerEvent) {
    const previous = points.get(event.pointerId);
    if (!previous) return;
    const next = point(event);
    points.set(event.pointerId, next);
    if (points.size === 2) {
      const other = Array.from(points.values()).find((p) => p !== next)!;
      const distance = (p: Point) => Math.hypot(p.x - other.x, p.y - other.y);
      scale(
        (zoom * distance(next)) / Math.max(1, distance(previous)),
        midpoint(previous, other),
        midpoint(next, other)
      );
    } else if (zoom > 1) {
      constrain(x + next.x - previous.x, y + next.y - previous.y);
    } else if (start && move) {
      swipe = (next.x - start.x) * 0.36;
    }
  }
  function release(event: PointerEvent) {
    if (!points.delete(event.pointerId) || points.size) return;
    dragging = false;
    swipe = 0;
    if (event.type !== 'pointerup' || !start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (zoom === 1 && Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) move?.(dx < 0 ? 1 : -1);
    else if (
      Math.hypot(dx, dy) < 4 &&
      document.elementFromPoint(event.clientX, event.clientY) === canvas
    )
      close();
  }

  $effect(() => {
    // A native non-passive listener keeps wheel zoom local to the image.
    canvas.addEventListener('wheel', wheel, { passive: false });
    const observer = new ResizeObserver(() => constrain(x, y));
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      canvas.removeEventListener('wheel', wheel);
    };
  });
</script>

<div
  class={['canvas', { dragging, paused, enlarged: zoom > 1, switching: direction !== 0 && !paused }]}
  role="group"
  aria-label="图片浏览"
  bind:this={canvas}
  style:--offset={direction * 32 + 'px'}
  onpointerdown={down}
  onpointermove={drag}
  onpointerup={release}
  onpointercancel={release}
  onlostpointercapture={release}
  ondblclick={(event) => scale(zoom === 1 ? 2 : 1, point(event))}
>
  <img
    bind:this={image}
    {src}
    alt={name}
    draggable="false"
    onerror={fail}
    style:transform={'translate3d(' + (x + swipe) + 'px,' + y + 'px,0) scale(' + zoom + ')'}
  />
</div>
<!-- Keep keyboard focus inside the viewer when a zoom limit is reached. -->
<div class={['tools', { paused }]} role="group" aria-label="图片缩放">
  <button
    type="button"
    aria-label="缩小"
    title="缩小 (-)"
    aria-disabled={zoom <= 1}
    tabindex={zoom <= 1 ? -1 : 0}
    onclick={() => zoom > 1 && step(-1)}
  >
    <Minus size={17} />
  </button>
  <button
    type="button"
    class="percent"
    aria-label="重置缩放"
    title="重置缩放 (0)"
    onclick={() => step(0)}
  >
    {Math.round(zoom * 100)}%
  </button>
  <button
    type="button"
    aria-label="放大"
    title="放大 (+)"
    aria-disabled={zoom >= limit}
    tabindex={zoom >= limit ? -1 : 0}
    onclick={() => zoom < limit && step(1)}
  >
    <Plus size={17} />
  </button>
</div>

<style>
  .canvas {
    position: absolute;
    inset: 0;
    display: grid;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    place-items: center;
    overflow: hidden;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
  }
  .switching {
    animation: slide-in 210ms cubic-bezier(0.2, 0.75, 0.25, 1);
  }
  @keyframes slide-in {
    from {
      opacity: 0.1;
      transform: translateX(var(--offset));
    }
  }
  img {
    display: block;
    max-width: 100%;
    max-height: 100%;
    width: auto;
    height: auto;
    border-radius: 8px;
    -webkit-user-drag: none;
  }
  .canvas:not(.paused, .dragging) img {
    transition: transform 165ms cubic-bezier(0.2, 0.75, 0.25, 1);
  }
  .enlarged {
    cursor: grab;
  }
  .enlarged.dragging {
    cursor: grabbing;
  }
  .tools {
    position: absolute;
    top: calc(100% + 12px);
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    padding: 3px;
    background: #242426;
    color: white;
    border: 1px solid #ffffff21;
    border-radius: 99px;
    box-shadow: 0 3px 12px #0002;
    font: inherit;
  }
  button {
    width: 36px;
    height: 36px;
    padding: 0;
    display: grid;
    place-items: center;
    cursor: pointer;
    border: 0;
    border-radius: 99px;
    font: inherit;
    color: inherit;
    background: transparent;
    touch-action: manipulation;
  }
  button[aria-disabled='true'] {
    opacity: 0.35;
    cursor: default;
  }
  button:not([aria-disabled='true']):hover {
    background: #fff2;
  }
  .paused button {
    transition: none;
  }
  .percent {
    width: 58px;
    font-size: 13px;
    font-weight: 550;
    font-variant-numeric: tabular-nums;
  }
</style>
