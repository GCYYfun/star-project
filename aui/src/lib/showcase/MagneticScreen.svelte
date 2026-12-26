<script lang="ts">
  import { on } from 'svelte/events';
  import { createMagnetDemo, layout, screenWidth, screenHeight, type Point } from './magnet.js';
  let { width, still }: { width: number; still: boolean } = $props();
  const field = createMagnetDemo();
  let pad: HTMLButtonElement;
  let elements = $state<HTMLSpanElement[]>([]);
  let held = $state(false);
  let source = $state<Point>({ x: screenWidth + 72, y: 175 });
  let pointer: number | undefined;
  let key: string | undefined;
  let wake: (() => void) | undefined;
  function locate(e: PointerEvent) {
    const bounds = pad.getBoundingClientRect();
    const scale = width / bounds.width;
    source = {
      x: (e.clientX - bounds.left) * scale - (width - screenWidth) / 2,
      y: (e.clientY - bounds.top) * scale - (520 - screenHeight) / 2
    };
  }
  function start(e: PointerEvent) {
    if (!e.isPrimary || e.button !== 0 || still || pointer !== undefined) return;
    pad.setPointerCapture(e.pointerId);
    pointer = e.pointerId;
    key = undefined;
    locate(e);
    held = true;
    wake?.();
  }
  function move(e: PointerEvent) {
    if (e.pointerId === pointer && !still) locate(e);
  }
  function release(event?: Event) {
    if (event instanceof PointerEvent && pointer !== event.pointerId) return;
    if (event instanceof KeyboardEvent && key !== event.key) return;
    if (pointer !== undefined && pad.hasPointerCapture(pointer)) pad.releasePointerCapture(pointer);
    pointer = undefined;
    key = undefined;
    held = false;
    wake?.();
  }
  function keydown(e: KeyboardEvent) {
    if (still || pointer !== undefined) return;
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      key = e.key;
      held = true;
      wake?.();
      return;
    }
    const points: Record<string, Point> = {
      ArrowLeft: { x: -32, y: 175 },
      ArrowRight: { x: 352, y: 175 },
      ArrowUp: { x: 140, y: -24 },
      ArrowDown: { x: 140, y: 456 }
    };
    if (Object.hasOwn(points, e.key)) {
      e.preventDefault();
      key = e.key;
      source = points[e.key];
      held = true;
      wake?.();
    }
  }

  $effect(() => {
    if (still) {
      release();
      return;
    }
    let id = 0,
      prev = 0;
    function draw(now: number) {
      id = 0;
      const bodies = field.step(prev ? (now - prev) / 1000 : 0.016, held ? source : null);
      prev = now;
      let active = held;
      for (const [i, body] of bodies.entries()) {
        const { x, y, angle } = body;
        elements[i].style.transform =
          x || y || angle
            ? 'translate(' +
              x.toFixed(2) +
              'px,' +
              y.toFixed(2) +
              'px) rotate(' +
              angle.toFixed(4) +
              'rad)'
            : '';
        if (x || y || angle) active = true;
      }
      if (active) id = requestAnimationFrame(draw);
    }
    wake = () => {
      if (!id) {
        prev = 0;
        id = requestAnimationFrame(draw);
      }
    };
    wake();
    const blur = on(window, 'blur', release);
    return () => {
      blur();
      cancelAnimationFrame(id);
      wake = undefined;
    };
  });
</script>

<button
  type="button"
  class="pad"
  bind:this={pad}
  aria-label="模拟磁吸，按住拖动，或按方向键，松开回弹"
  aria-pressed={held}
  disabled={still}
  onpointerdown={start}
  onpointermove={move}
  onpointerup={release}
  onlostpointercapture={release}
  onpointercancel={release}
  onblur={release}
  onkeydown={keydown}
  onkeyup={release}
>
  <span class="screen" aria-hidden="true">
    {#each layout as piece, i}
      <span
        class="piece"
        data-part={i}
        bind:this={elements[i]}
        style:left={piece[0] + 'px'}
        style:top={piece[1] + 'px'}
        style:width={piece[2] + 'px'}
        style:height={piece[3] + 'px'}
      >
        {#if i === 0}<span class="brand"><i></i>Libraries</span>
        {:else if i === 1}<span class="action">···</span>
        {:else if i === 2}<span class="action menu"></span>
        {:else if i === 3}
          <svg viewBox="0 0 50 50" fill="none" width="50" height="50">
            <rect width="50" height="50" rx="13" fill="#26262a" />
            <g transform="rotate(34 25 25)" stroke-width="7" stroke-linecap="butt">
              <path d="M15 23v6a10 10 0 0 0 20 0v-6" stroke="#f16056" />
              <path d="M15 21v-8m20 8v-8" stroke="#eaeaef" />
            </g>
          </svg>
        {:else if i === 4}<span class="title">Magnetic UI</span>
        {:else if i === 5}<span class="description">
            An interface that feels a magnet. Hold and drag to pull the controls. Release to let them
            spring back.
          </span>
        {:else}<span class="tabs"><span>Preview</span>Documentation</span>{/if}
      </span>
    {/each}
    <span class="home"></span>
  </span>
  <span
    class="pole"
    data-held={held}
    aria-hidden="true"
    style:left={source.x + (width - screenWidth) / 2 + 'px'}
    style:top={source.y + (520 - screenHeight) / 2 + 'px'}
  >
    <span></span>
  </span>
</button>

<style>
  .pad,
  .screen,
  .piece,
  .home,
  .pole {
    position: absolute;
    display: block;
  }
  .pad {
    font: 500 16px/1.25 var(--font-sans);
    color: #eee;
    inset: 0;
    width: 100%;
    height: 100%;
    padding: 0;
    border: 0;
    background: none;
    user-select: none;
    touch-action: none;
    cursor: grab;
    text-align: left;
    -webkit-tap-highlight-color: transparent;
  }
  .pad[aria-pressed='true'] {
    cursor: grabbing;
  }
  .pad:disabled {
    cursor: default;
    touch-action: auto;
  }
  .screen {
    left: 50%;
    top: 50%;
    translate: -50% -50%;
    width: 320px;
    height: 432px;
    border-radius: 24px;
    background: #0d0d0f;
    box-shadow:
      0 14px 32px #0007,
      0 0 0 1px #ffffff10,
      inset 0 1px #ffffff0a;
    overflow: hidden;
  }
  .piece {
    transform-origin: center;
    will-change: transform;
  }
  .brand,
  .action,
  .tabs {
    height: 100%;
    display: flex;
    align-items: center;
  }
  .brand {
    gap: 9px;
    font-size: 17px;
    letter-spacing: -0.5px;
    font-weight: 600;
  }
  .brand i {
    width: 18px;
    height: 19px;
    transform: skewY(-17deg);
    background: repeating-linear-gradient(to right, #eee 0 4px, transparent 4px 7px);
  }
  .action {
    justify-content: center;
    border-radius: 11px;
    background: #202024;
    font-weight: 700;
    letter-spacing: 0.5px;
  }
  .menu::after {
    content: '';
    width: 14px;
    height: 5px;
    border-block: 1.6px solid #fff;
  }
  .title {
    font-size: 36px;
    line-height: 43px;
    letter-spacing: -1.7px;
    font-weight: 560;
  }
  .description {
    display: block;
    font: 400 14px/18px var(--font-sans);
    letter-spacing: -0.18px;
    color: #a3a3a9;
  }
  .tabs {
    border-radius: 14px;
    background: #1b1b1d;
    justify-content: space-between;
    font-size: 13px;
    letter-spacing: -0.3px;
    padding: 4px 13px 4px 4px;
    color: #aaa;
  }
  .tabs span {
    display: grid;
    place-items: center;
    background: #343438;
    color: #fff;
    border-radius: 11px;
    height: 100%;
    width: 80px;
  }
  .home {
    bottom: 10px;
    left: 35%;
    width: 30%;
    height: 4px;
    background: #888;
    border-radius: 9px;
  }
  .pole {
    translate: -50% -50%;
    pointer-events: none;
    width: 48px;
    height: 48px;
    border-radius: 50%;
    border: 1px dashed #ffffff5e;
    color: #f7f7f9;
    display: grid;
    place-items: center;
  }
  .pole > span {
    display: block;
    width: 27px;
    height: 12px;
    rotate: -35deg;
    border-radius: 4px;
    background: linear-gradient(90deg, #f16353 0 50%, #eee 50%);
    box-shadow: 0 0 18px #ff897650;
  }
  .pole[data-held='true'] {
    background: #ffffff15;
    border-color: #fff;
  }
  .pole:not([data-held='true'])::after {
    content: 'HOLD + DRAG';
    white-space: nowrap;
    letter-spacing: 1px;
    font: 500 10px/1 var(--mono);
    position: absolute;
    top: 60px;
    color: #aaa;
  }
</style>
