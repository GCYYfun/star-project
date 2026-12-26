<script module lang="ts">
  export type ShowcaseProps = {
    /** Omit to follow the OS preference. The play button also supports bind:paused. */
    paused?: boolean;
    onPlayback?: (paused: boolean) => void;
    class?: string;
    style?: string;
  };
</script>

<script lang="ts">
  import type { Snippet } from 'svelte';
  import { stopped } from '../internal/motion.svelte.js';
  import { suspended } from '../internal/environment.svelte.js';
  import './stage.css';

  let {
    height,
    paused = $bindable(),
    onPlayback,
    class: className,
    style,
    children
  }: ShowcaseProps & { height: number; children: Snippet<[number, boolean]> } = $props();
  let host: HTMLDivElement;
  let width = $state(880);
  $effect(() => {
    const fit = new ResizeObserver(([entry]) => (width = entry.contentRect.width));
    fit.observe(host);
    return () => fit.disconnect();
  });
  const held = $derived(stopped(paused));
  const still = suspended(
    () => host,
    () => held
  );
  const scale = $derived(Math.min(1, width / 880));
</script>

<div class={['aui-showcase', 'mui-stage', className]} {style} bind:this={host}>
  <div class="vp-fit" data-paused-by-user={held} style:height={height * scale + 'px'}>
    <div
      class="vp-stage"
      data-paused={still()}
      style:width={Math.max(880, width) + 'px'}
      style:height={height + 'px'}
      style:transform={scale < 1 ? 'scale(' + scale + ')' : null}
      style:--accent="rgb(237,237,237)"
    >
      {@render children(Math.max(width, 880), still())}
    </div>
    <button
      type="button"
      class="mui-play"
      data-playing={!held}
      aria-label={held ? '播放模拟演示' : '暂停模拟演示'}
      onclick={() => {
        const next = !held;
        paused = next;
        onPlayback?.(next);
      }}
    >
      <svg class="mui-ico-pause" aria-hidden="true" viewBox="0 0 16 16">
        <rect x="4" y="3" width="2.75" height="10" rx="1" /><rect
          x="9.25"
          y="3"
          width="2.75"
          height="10"
          rx="1"
        />
      </svg>
      <svg class="mui-ico-play" aria-hidden="true" viewBox="0 0 16 16">
        <path
          d="M5.25 3.6c0-.6.65-.97 1.17-.66l6.3 3.9c.5.3.5 1.02 0 1.32l-6.3 3.9c-.52.31-1.17-.06-1.17-.66V3.6Z"
        />
      </svg>
    </button>
  </div>
</div>
