<script lang="ts">
  import { untrack } from 'svelte';
  import {
    StreamingMessage,
    streamEffects,
    playText,
    streamSpeeds,
    type StreamStatus,
    type StreamEffect
  } from '#lib';
  import { onMount } from 'svelte';
  let {
    paused,
    initial = 'fade',
    rate = undefined
  }: { paused?: boolean; initial?: StreamEffect; rate?: number } = $props();
  const labels: Record<StreamEffect, string> = {
    typewriter: '打字机',
    fade: '淡入',
    scale: '缩放',
    rise: '上浮',
    wave: '波浪'
  };
  let mode = $state<StreamEffect>(untrack(() => initial));
  let compare = $state(false);
  const message =
    '清晨，第一艘渔船进港的时候，面包店也刚打开门。街上有两种气味，一种是潮湿的海盐，一种是刚烤好的黄油。\n\n到了傍晚，海面把落日拆成细碎的金色。';
  let speed = $derived(rate ?? 1);
  let text = $state('');
  let status = $state<StreamStatus>('streaming');
  let ready = $state(false);
  let cancel: (() => void) | undefined;

  function play(next: StreamEffect) {
    cancel?.();
    mode = next;
    status = 'streaming';
    text = '';
    const sample = compare ? message.slice(0, message.indexOf('。') + 1) : message;
    cancel = playText(
      sample,
      (value, done) => {
        text = value;
        if (done) status = 'complete';
      },
      { speed: () => speed, rate: compare ? 12 : 22 }
    );
  }
  function toggle() {
    if (status === 'streaming') {
      cancel?.();
      status = 'stopped';
    } else play(mode);
  }

  onMount(() => {
    ready = true;
    play(mode);
    return () => cancel?.();
  });
</script>

{#if compare}
  <div class="comparison">
    {#each streamEffects as key}
      <div class="row">
        <strong>{labels[key]}</strong>
        <StreamingMessage {speed} {text} {status} {paused} effect={key} />
      </div>
    {/each}
  </div>
{:else}
  {#if rate === undefined}
    <div class="actions modes" role="group" aria-label="文字动效">
      {#each streamEffects as key}
        <button type="button" disabled={!ready} aria-pressed={mode === key} onclick={() => play(key)}>
          {labels[key]}
        </button>
      {/each}
    </div>
  {/if}
  <div class="sample"><StreamingMessage {speed} {text} {status} {paused} effect={mode} /></div>
{/if}
<div class="actions controls">
  <button type="button" disabled={!ready} onclick={toggle}>
    {status === 'streaming' ? '停止' : '重新播放'}
  </button>
  {#if rate === undefined}
    <label>
      速度 <select aria-label="文字速度" bind:value={speed}>
        {#each streamSpeeds as rate}<option value={rate}>{rate}×</option>{/each}
      </select>
    </label>
    <button
      type="button"
      disabled={!ready}
      onclick={() => {
        compare = !compare;
        play(mode);
      }}
    >
      {compare ? '单项预览' : '同屏对比'}
    </button>
  {/if}
</div>

<style>
  .controls label {
    font: inherit;
    font-size: 13px;
    display: flex;
    gap: 5px;
    align-items: center;
  }
  .controls select {
    color: inherit;
    font: inherit;
    background: transparent;
    border: 1px solid #8886;
    border-radius: 8px;
    padding: 5px;
  }
  .controls {
    flex-wrap: wrap;
    display: flex;
    gap: 8px;
    justify-content: space-between;
    margin-top: 14px;
  }
  .row {
    display: grid;
    grid-template-columns: 3.4em minmax(0, 1fr);
    gap: 10px;
    align-items: baseline;
    padding: 14px 0;
    min-height: 4.9em;
    line-height: 1.7;
    font-size: 16px;
  }
  .row + .row {
    border-top: 1px solid #8883;
  }
  .row strong {
    font-weight: 500;
    color: color-mix(in srgb, currentColor 68%, transparent);
    font-size: 13px;
  }
  @media (max-width: 560px) {
    .row {
      min-height: 5.6em;
      font-size: 15px;
      grid-template-columns: 2.8em minmax(0, 1fr);
      padding-block: 9px;
    }
  }

  .sample {
    font-size: 16px;
    line-height: 1.8;
    min-height: 10.8em;
  }
  .modes {
    display: flex;
    align-items: center;
    gap: 3px;
    flex-wrap: wrap;
    margin-bottom: 20px;
  }
  button {
    font: inherit;
    font-size: 13px;
    border-radius: 20px;
    color: inherit;
    background: none;
    cursor: pointer;
    padding: 7px 14px;
    border: 1px solid #8886;
  }
  .modes button {
    border-color: transparent;
    padding: 6px 10px;
  }
  button:hover {
    background: #8882;
  }
  button[aria-pressed='true'] {
    color: light-dark(white, #151515);
    background: light-dark(#202020, #fafafa);
  }
  @media (max-width: 440px) {
    .modes button {
      padding-inline: 5px;
    }
    .modes {
      gap: 0;
    }
    .sample {
      min-height: 12.6em;
    }
  }
</style>
