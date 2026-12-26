<script module lang="ts">
  import type { Snippet } from 'svelte';
  import type { LiquidControlProps } from './surface.svelte.js';
  export type LiquidMenuProps = LiquidControlProps & {
    open?: boolean;
    labels?: readonly [string, string, string];
    icon?: Snippet<[number]>;
    onPick?: (index: number) => void;
  };
  // The public menu opens left to right, then returns as a single mass.
  const offsets = [
    [-54, -34],
    [0, -64],
    [54, -34]
  ];
  const expand = { duration: 550, ease: 'cubic-bezier(0.34, 1.56, 0.64, 1)' };
  const contract = { duration: 250, ease: 'cubic-bezier(0.22, 1, 0.36, 1)' };
</script>

<script lang="ts">
  import { onDestroy } from 'svelte';
  import Liquid from '../Liquid.svelte';
  import LiquidItem from '../LiquidItem.svelte';
  import { stopped } from '../internal/motion.svelte.js';
  import { surface } from './surface.svelte.js';

  let {
    open = $bindable(false),
    paused,
    theme = 'auto',
    labels = ['新建文件', '添加图片', '新建文件夹'],
    icon,
    onPick,
    blur,
    contrast
  }: LiquidMenuProps = $props();
  let element = $state<HTMLDivElement>();
  let toggleButton: HTMLButtonElement;
  const finish = surface(
    () => element,
    () => theme
  );
  const still = $derived(stopped(paused));
  let dip = $state(false);
  let frame = 0;
  let timer: ReturnType<typeof setTimeout>;
  function clear() {
    if (frame) cancelAnimationFrame(frame);
    clearTimeout(timer);
    dip = false;
  }
  onDestroy(clear);
  function toggle() {
    if (open) {
      clear();
      if (!still) {
        frame = requestAnimationFrame(() => (dip = true));
        timer = setTimeout(() => (dip = false), 700);
      }
    }
    open = !open;
  }
  function pick(i: number, keyboard: boolean) {
    if (!open) return;
    toggle();
    if (keyboard) toggleButton.focus();
    onPick?.(i);
  }
</script>

<Liquid
  bind:element
  {...finish()}
  {paused}
  {blur}
  {contrast}
  class={['aui-pm', { 'aui-pm-open': open, 'aui-pm-anticipating': dip, 'aui-pm-still': still }]}
>
  {#each offsets as [x, y], i}
    <LiquidItem
      class="aui-pm-slot"
      x={open ? x : 0}
      y={open ? y : 0}
      transition={open ? expand : contract}
      delay={open ? 40 * i : 0}
    >
      <button
        type="button"
        class="aui-pm-btn aui-pm-sat"
        disabled={!open}
        aria-label={labels[i]}
        onclick={(e) => pick(i, e.detail === 0)}
      >
        <span class="aui-pm-sat-icon" style:--aui-pm-delay={120 + 40 * i + 'ms'}>
          {#if icon}{@render icon(i)}
          {:else}
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              stroke-width="1.4"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              {#if i === 0}
                <path
                  d="M9 1.5H4A1.5 1.5 0 0 0 2.5 3v10A1.5 1.5 0 0 0 4 14.5h8a1.5 1.5 0 0 0 1.5-1.5V6z"
                /><path d="M9 1.5V6h4.5" />
              {:else if i === 1}
                <rect x="1.5" y="1.5" width="13" height="13" rx="2" /><circle
                  cx="5.5"
                  cy="5.5"
                  r="1.25"
                /><path d="M14.5 10.5L11 7l-7.5 7.5" />
              {:else}<path
                  d="M14.5 12.5A1.5 1.5 0 0 1 13 14H3a1.5 1.5 0 0 1-1.5-1.5V3A1.5 1.5 0 0 1 3 1.5h3L7.5 4H13a1.5 1.5 0 0 1 1.5 1.5z"
                />{/if}
            </svg>
          {/if}
        </span>
      </button>
    </LiquidItem>
  {/each}
  <LiquidItem class="aui-pm-slot">
    <button
      bind:this={toggleButton}
      class="aui-pm-btn aui-pm-main"
      type="button"
      aria-expanded={open}
      aria-label={open ? '收起菜单' : '展开菜单'}
      onclick={toggle}
    >
      <span class="aui-pm-plus">
        <svg
          width="20"
          height="20"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          stroke-width="1.75"
          stroke-linecap="round"
          aria-hidden="true"
        >
          <path d="M10 4V16M4 10H16" />
        </svg>
      </span>
    </button>
  </LiquidItem>
</Liquid>
