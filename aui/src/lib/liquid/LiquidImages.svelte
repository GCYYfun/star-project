<script module lang="ts">
  import type { ImageMeltOptions } from '../engines/liquid-gooey/imageMelt.js';
  export type LiquidImagesProps = {
    images: readonly [string, string];
    alt?: readonly [string, string];
    paused?: boolean;
    melt?: ImageMeltOptions;
  };
  const size = 84;
  const height = 200;
  const middle = (height - size) / 2;
</script>

<script lang="ts">
  import Liquid from '../Liquid.svelte';
  import LiquidItem from '../LiquidItem.svelte';
  import { clamp } from '../internal/motion.svelte.js';
  import { drag, type Point } from './drag.js';

  let { images, alt = ['', ''], paused, melt }: LiquidImagesProps = $props();
  let element = $state<HTMLDivElement>();
  let positions = $state([
    { x: 0, y: middle },
    { x: 108, y: middle }
  ]);
  function place(width: number, gap: number) {
    const space = clamp(gap, 4, Math.max(4, width - 2 * size - 8));
    const left = Math.max(0, (width - 2 * size - space) / 2);
    positions = [
      { x: left, y: middle },
      { x: left + size + space, y: middle }
    ];
  }
  function move(i: number, pos: Point) {
    const rect = element?.getBoundingClientRect();
    if (!rect) return;
    positions[i] = {
      x: clamp(pos.x, 0, Math.max(0, rect.width - size)),
      y: clamp(pos.y, 0, Math.max(0, rect.height - size))
    };
  }
  $effect(() => {
    const group = element;
    if (!group) return;
    let prev = 0;
    const observe = new ResizeObserver(() => {
      const width = group.getBoundingClientRect().width;
      if (!width || width === prev) return;
      if (!prev) place(width, 20);
      else positions.forEach((pos, i) => move(i, { x: pos.x + (width - prev) / 2, y: pos.y }));
      prev = width;
    });
    observe.observe(group);
    return () => observe.disconnect();
  });
  function toggle() {
    if (!element) return;
    const width = element.getBoundingClientRect().width;
    if (Math.abs(positions[1].x - positions[0].x) <= size + 20) place(width, 90);
    else place(width, 20);
  }
  function keydown(i: number, e: KeyboardEvent) {
    const delta: Record<string, [number, number]> = {
      ArrowRight: [8, 0],
      ArrowLeft: [-8, 0],
      ArrowDown: [0, 8],
      ArrowUp: [0, -8]
    };
    if (!Object.hasOwn(delta, e.key)) return;
    e.preventDefault();
    const [dx, dy] = delta[e.key];
    move(i, { x: positions[i].x + dx, y: positions[i].y + dy });
  }
</script>

<Liquid class="aui-mp" {paused} bind:element style={'width:min(100%,420px);height:' + height + 'px'}>
  {#each images as src, i}
    <LiquidItem effect="melt" {melt}>
      <button
        type="button"
        class="aui-mp-card"
        aria-label="切换图片间距"
        title={alt[i] || '拖动或按方向键移动图片'}
        style:left={positions[i].x + 'px'}
        style:top={positions[i].y + 'px'}
        style:width={size + 'px'}
        style:height={size + 'px'}
        {@attach drag({ position: () => positions[i], move: (point) => move(i, point) })}
        onclick={toggle}
        onkeydown={(e) => keydown(i, e)}
      >
        <img {src} alt={alt[i]} draggable={false} />
      </button>
    </LiquidItem>
  {/each}
</Liquid>
