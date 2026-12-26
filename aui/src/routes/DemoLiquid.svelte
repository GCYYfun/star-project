<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { LiquidMenu, LiquidSlider, LiquidCard, LiquidImages } from '#lib';
  import type { Settings } from './catalog.js';

  let {
    settings: s,
    paused,
    mini = false
  }: { settings: Settings; paused: boolean; mini?: boolean } = $props();
  let open = $state(untrack(() => mini));
  let selection = $state('');
  let visible = $state(false);
  let root: HTMLDivElement;
  let percentage = $state((84 / 188) * 100);
  const surface = $derived({ paused, blur: s.blur, contrast: s.contrast });

  onMount(() => {
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(root);
    return () => io.disconnect();
  });
  $effect(() => {
    if (paused || !mini || !visible) return;
    const timer = setTimeout(() => (open = !open), open ? 3200 : 880);
    return () => clearTimeout(timer);
  });
</script>

<div class={['liquid-demo', { mini }]} bind:this={root}>
  {#if s.effect === 'morph'}
    <LiquidMenu {...surface} bind:open onPick={(i) => (selection = ['文件', '图片', '文件夹'][i])} />
  {:else if s.effect === 'move'}
    <LiquidSlider {...surface} bind:value={percentage} />
  {:else if s.effect === 'bend'}
    <LiquidCard {...surface} />
  {:else}
    <LiquidImages
      {paused}
      images={['/images/melt-a.jpg', '/images/melt-b.jpg']}
      alt={['红花与眼睛', '霓虹灯下的人像']}
      melt={{ blur: s.meltBlur, contrast: s.meltContrast }}
    />
  {/if}
  {#if !mini}
    <span role="status">
      {#if s.effect === 'morph'}{open
          ? '选择一种附件'
          : selection
            ? '已选择' + selection
            : '点击加号展开菜单'}
      {:else if s.effect === 'move'}拖动滑块 · {Math.round(percentage)}%
      {:else if s.effect === 'bend'}按住卡片拖动，松开回弹
      {:else}拖动图片靠近或分开，点击切换间距{/if}
    </span>
  {/if}
</div>

<style>
  .liquid-demo {
    position: relative;
    display: grid;
    place-items: center;
    width: 100%;
    min-width: 0;
    height: 260px;
    padding-bottom: 16px;
  }
  .mini {
    height: 100%;
    padding: 0;
  }
  .mini :global(.aui-pm) {
    transform: scale(1.24);
  }
  span {
    position: absolute;
    bottom: 0;
    color: var(--muted);
    font-size: 13px;
  }
</style>
