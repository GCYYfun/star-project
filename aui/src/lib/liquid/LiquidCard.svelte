<script module lang="ts">
  import type { Snippet } from 'svelte';
  import type { LiquidControlProps } from './surface.svelte.js';
  export type LiquidCardProps = LiquidControlProps & {
    title?: string;
    detail?: string;
    icon?: Snippet;
    label?: string;
  };
  const bend = { vertical: 0.6, horizontal: 0.35 };
  const bounce = 'transform 400ms cubic-bezier(0.34,1.40,0.64,1)';
</script>

<script lang="ts">
  import { onDestroy } from 'svelte';
  import Liquid from '../Liquid.svelte';
  import LiquidItem from '../LiquidItem.svelte';
  import { clamp, stopped } from '../internal/motion.svelte.js';
  import { drag, type Point } from './drag.js';
  import { surface } from './surface.svelte.js';
  let {
    title = 'Gooey Project',
    detail = '45 files',
    label = '拖动卡片',
    icon,
    blur,
    contrast,
    paused,
    theme = 'auto'
  }: LiquidCardProps = $props();
  let element = $state<HTMLDivElement>();
  let card: HTMLButtonElement;
  const finish = surface(
    () => element,
    () => theme
  );
  let x = $state(0),
    y = $state(0),
    releasing = $state(false);
  let timer: ReturnType<typeof setTimeout>;
  onDestroy(() => clearTimeout(timer));
  function move(pos: Point) {
    const box = element?.getBoundingClientRect();
    if (!box) return;
    const rect = card.getBoundingClientRect();
    const maxX = Math.max(0, (box.width - rect.width) / 2);
    const maxY = Math.max(0, (box.height - rect.height) / 2);
    releasing = false;
    x = clamp(pos.x, -maxX, maxX);
    y = clamp(pos.y, -maxY, maxY);
  }
  function release() {
    clearTimeout(timer);
    releasing = true;
    x = y = 0;
    timer = setTimeout(() => (releasing = false), 400);
  }
  function press() {
    move({ x: 40, y: -50 });
    clearTimeout(timer);
    timer = setTimeout(release, 125);
  }
  function keydown(e: KeyboardEvent) {
    const delta: Record<string, [number, number]> = {
      ArrowRight: [32, 0],
      ArrowLeft: [-32, 0],
      ArrowDown: [0, 32],
      ArrowUp: [0, -32]
    };
    if (!Object.hasOwn(delta, e.key)) return;
    e.preventDefault();
    const [dx, dy] = delta[e.key];
    move({ x: x + dx, y: y + dy });
  }
</script>

<Liquid class="aui-dgc" {paused} bind:element {...finish()} {blur} {contrast}>
  <LiquidItem effect="bend" {bend}>
    <button
      class="aui-dgc-card"
      type="button"
      aria-label={label}
      bind:this={card}
      style:transform={'translate(' + x + 'px,' + y + 'px)'}
      style:transition={releasing && !stopped(paused) ? bounce : 'none'}
      style:--dgc-cb="0.3"
      {@attach drag({
        position: () => {
          clearTimeout(timer);
          return { x, y };
        },
        move,
        end: release
      })}
      onkeydown={keydown}
      onkeyup={(e) => {
        if (e.key.startsWith('Arrow')) release();
      }}
      onblur={release}
      onclick={press}
    >
      <span class="aui-dgc-chip" aria-hidden="true">
        {#if icon}{@render icon()}
        {:else}<svg
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            stroke-width="1.4"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path
              d="M14.5 12.5A1.5 1.5 0 0 1 13 14H3a1.5 1.5 0 0 1-1.5-1.5V3A1.5 1.5 0 0 1 3 1.5h3L7.5 4H13a1.5 1.5 0 0 1 1.5 1.5z"
            />
          </svg>{/if}
      </span>
      <span class="aui-dgc-title">{title}</span>
      <span class="aui-dgc-count">{detail}</span>
    </button>
  </LiquidItem>
</Liquid>
