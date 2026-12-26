<script lang="ts">
  import { ImageGeneration } from '#lib';
  import RefreshCw from '@lucide/svelte/icons/refresh-cw';
  import type { Settings } from './catalog.js';
  let {
    settings: s,
    paused,
    mini = false
  }: { settings: Settings; paused: boolean; mini?: boolean } = $props();
  const pool = ['/images/gen-1.jpg', '/images/gen-2.jpg', '/images/gen-3.jpg'];
  const descriptions = ['绿林树枝上的白色小兽', '蓝色逆光中的人像', '峡谷间的阳光'];
  let photo = $state(pool[0]);
  const usePool = $derived(s.scene === 'reference');
  const images = $derived(usePool ? (paused ? photo : pool) : '/' + s.scene + '.svg');
  const alt = $derived(
    usePool
      ? descriptions[pool.indexOf(photo)]
      : s.scene === 'mountains'
        ? '雪山上的月光'
        : '夕阳下的沙丘'
  );
  let error = $state(false);
  let version = $state(0);
  let ready = $state(false);
  let visible = $state(false);
  let hiding = $state(false);
  const key = $derived([s.image, s.scene, s.autoReveal, version].join(':'));
  $effect.pre(() => {
    void key;
    ready = false;
    visible = false;
    hiding = false;
  });
  let showStill = $state(true);
  let component = $state<ImageGeneration>();
  function toggle() {
    if (component?.isImageActive()) component.triggerHide();
    else component?.triggerReveal({ hold: 'manual' });
  }
  function regenerate() {
    if (error) {
      error = false;
      showStill = true;
      version++;
      return;
    }
    if (paused) {
      showStill = !showStill;
      return;
    }
    if (!ready && s.autoReveal) {
      version++;
      return;
    }
    component?.triggerRegenerate({ durationMs: 3000 });
  }
</script>

<div class={['picture', { mini }]}>
  {#key key}
    <ImageGeneration
      bind:this={component}
      preset={s.image}
      theme={usePool ? 'dark' : 'auto'}
      {paused}
      pixelScale={s.scale}
      {images}
      {alt}
      autoReveal={mini || s.autoReveal}
      strength={s.strength}
      cardBg="#1b1b1b"
      revealed={paused ? showStill : undefined}
      onImageError={() => {
        error = true;
        ready = false;
      }}
      onCycle={(event) => {
        if (event.src && pool.includes(event.src)) photo = event.src;
        ready = event.phase === 'visible';
        hiding = event.phase === 'hide';
        visible = ready || event.phase === 'reveal';
        error = false;
      }}
      borderRadius={mini ? 16 : 20}
      style={mini ? 'display:grid;width:100%' : 'display:grid;width:min(100%,280px)'}
    >
      <div class="sizing"></div>
    </ImageGeneration>
  {/key}
  {#if !mini}
    <div class="toolbar">
      {#if !s.autoReveal && !paused && !error}
        <button class="small-btn" disabled={hiding} aria-pressed={visible} onclick={toggle}>
          {visible ? '隐藏图片' : '显示图片'}
        </button>
      {/if}
      <button
        class="small-btn"
        onclick={regenerate}
        disabled={!s.autoReveal && !paused && !error && !visible}
        title={!s.autoReveal && !paused && !error && !visible ? '先显示图片再重新生成' : undefined}
      >
        <RefreshCw size={14} />
        {error
          ? '加载失败，重试'
          : paused
            ? showStill
              ? '查看加载画面'
              : '查看目标图片'
            : !s.autoReveal
              ? '重新生成'
              : ready
                ? '重新显影'
                : '重新播放'}
      </button>
    </div>
  {/if}
</div>

<style>
  .picture {
    display: grid;
    place-items: center;
    width: min(90%, 340px);
    gap: 18px;
  }
  .sizing {
    width: 100%;
    aspect-ratio: 1;
  }
  .mini {
    width: min(73%, 252px);
  }
  .mini .sizing {
    aspect-ratio: 1.2;
  }
  .toolbar {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
  }
  .small-btn:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .small-btn {
    background: var(--tile);
  }
</style>
