<script lang="ts">
  import { untrack } from 'svelte';
  import { mergeVoiceButtons } from './merge.js';
  import phoneMic from './assets/voice-mic-20.svg';

  let {
    mobile = false,
    muted = $bindable(false),
    paused,
    closed,
    toggle
  }: {
    mobile?: boolean;
    muted?: boolean;
    paused: boolean;
    closed: boolean;
    toggle: () => void;
  } = $props();
  let host: HTMLDivElement;
  const uid = $props.id();
  const id = 'mock-goo-' + uid.replace(/[^a-zA-Z0-9_-]/g, '');
  let previous = untrack(() => closed);
  $effect(() => {
    const changed = previous !== closed;
    previous = closed;
    if (!paused && changed) return mergeVoiceButtons(host, closed);
  });
</script>

{#snippet start(size: number)}
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    {#each [[2.5, 6.5, 3], [6, 4, 8], [9.5, 2.5, 11], [13, 5.5, 5]] as [x, y, h]}
      <rect x={x - 0.9} {y} width="1.8" height={h} rx="0.9" fill="currentColor" />
    {/each}
  </svg>
{/snippet}

<div
  class={['mock-goo-host', mobile && 'mock-phone-actions']}
  data-closed={closed ? '' : undefined}
  bind:this={host}
>
  <div class="mock-goo-frost" aria-hidden="true"></div>
  <svg class="mock-goo-defs" width="0" height="0" aria-hidden="true" focusable="false">
    <filter {id} x="-30%" y="-30%" width="160%" height="160%" color-interpolation-filters="sRGB"
    ></filter>
  </svg>
  <div class="mock-goo" style:filter={'url(#' + id + ')'} aria-hidden="true">
    <span></span><span></span>
  </div>
  {#if mobile}
    <div class="mock-phone-btn" data-goo-part="mic">
      <button
        class="aui-voice-control"
        type="button"
        disabled={closed}
        aria-pressed={muted}
        aria-label={muted ? '取消演示静音' : '演示静音'}
        onclick={() => (muted = !muted)}
      >
        <img src={phoneMic} alt="" width="20" height="20" draggable="false" />
      </button>
    </div>
  {:else}
    <button
      class="mock-vchat-btn"
      data-goo-part="mic"
      type="button"
      disabled={closed}
      aria-pressed={muted}
      aria-label={muted ? '取消演示静音' : '演示静音'}
      onclick={() => (muted = !muted)}
    >
      <span class="mk-ico mk-ico-mic"></span>
    </button>
  {/if}
  <button
    type="button"
    class={mobile ? 'mock-phone-btn' : 'mock-vchat-btn mock-vchat-close'}
    data-goo-part="close"
    aria-label={closed ? '继续演示' : '暂停演示'}
    onclick={toggle}
  >
    <span class="mock-swap-icon" data-icon="x">
      <span class={mobile ? 'mock-phone-close' : 'mk-ico mk-ico-plus mk-ico-x'}></span>
    </span>
    <span class="mock-swap-icon" data-icon="start">{@render start(mobile ? 20 : 16)}</span>
  </button>
</div>
