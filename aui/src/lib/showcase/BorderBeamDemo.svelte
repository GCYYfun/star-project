<script module lang="ts">
  import type { BorderBeamProps } from '../engines/border-beam/types.js';
  export type BorderBeamDemoProps = Pick<
    BorderBeamProps,
    | 'size'
    | 'look'
    | 'colorVariant'
    | 'strength'
    | 'duration'
    | 'active'
    | 'paused'
    | 'style'
    | 'onActivate'
    | 'onDeactivate'
  > & {
    /** Use the neutral playground card for any beam preset. */
    card?: boolean;
  };
</script>

<script lang="ts">
  import BorderBeam from '../BorderBeam.svelte';
  import plus from './plus-16.svg';
  let { card = false, size = 'md', ...props }: BorderBeamDemoProps = $props();
</script>

<BorderBeam
  {...props}
  {size}
  class="aui-beam-example"
  theme="dark"
  borderRadius={!card && size === 'line' ? 20 : undefined}
>
  {#if card}
    <div class="beam-card" role="img" aria-label="边光卡片">
      <div class="beam-card-line beam-card-line--title"></div>
      <div class="beam-card-line"></div>
      <div class="beam-card-line beam-card-line--short"></div>
    </div>
  {:else if size === 'sm'}
    <div class="mock-icon-btn" role="img" aria-label="停止按钮边光">
      <div class="mock-icon-btn-square"></div>
    </div>
  {:else if size === 'line'}
    <div class="mock-search" role="img" aria-label="搜索框边光">
      <div class="mock-search-inner">
        <svg
          aria-hidden="true"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <circle cx="11" cy="11" r="8"></circle>
          <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
        </svg>
        <span>Search</span>
      </div>
    </div>
  {:else}
    <div class="mock-chat" role="img" aria-label="视频提示词边光">
      <div class="vp-label">Prompt</div>
      <div class="vp-text">Generate a video of Porsche car racing in 1980</div>
      <div class="vp-row">
        <div class="vp-chip vp-add"><img src={plus} width="16" height="16" alt="" /></div>
        <div class="vp-chip vp-go"><span>Generate</span></div>
      </div>
    </div>
  {/if}
</BorderBeam>

<style>
  /* The example and card match beam-mocks.tsx, examples.css and beam.html. */
  :global(.aui-beam-example) {
    --c-mock-bg: #1d1d1d;
    --c-mock-border: rgba(44, 47, 54, 0.52);
    --c-mock-glow: rgba(255, 255, 255, 0.02);
    --c-mock-search-text: #565656;
    --c-mock-square: rgba(217, 217, 217, 0.8);
    color: #fff;
    font-family: Inter, var(--font-sans, sans-serif);
  }
  :global(.aui-beam-example::before),
  :global(.aui-beam-example::after) {
    box-sizing: content-box;
  }
  :global(.aui-beam-example) * {
    box-sizing: border-box;
  }
  .beam-card {
    width: 250px;
    max-width: 100%;
    padding: 24px 26px;
    border-radius: 16px;
    background: rgba(29, 29, 29, 0.7);
    box-shadow:
      inset 0 0 0 1px rgba(44, 47, 54, 0.52),
      inset 0 0 50px 0 rgba(255, 255, 255, 0.02);
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .beam-card-line {
    height: 8px;
    border-radius: 4px;
    background: rgba(238, 238, 239, 0.08);
  }
  .beam-card-line--title {
    height: 10px;
    width: 55%;
    background: rgba(238, 238, 239, 0.14);
  }
  .beam-card-line--short {
    width: 78%;
  }

  .mock-chat {
    --vp-bg: rgba(29, 29, 29, 0.7);
    --vp-border: rgba(44, 47, 54, 0.52);
    --vp-glow: rgba(255, 255, 255, 0.02);
    --vp-label: #808080;
    --vp-text: #d8d8d8;
    --vp-chip-bg: rgba(255, 255, 255, 0.06);
    --vp-chip-line: rgba(255, 255, 255, 0.04);
    --vp-chip-top: rgba(255, 255, 255, 0.04);
    --vp-chip-text: #efefef;
    box-sizing: border-box;
    width: 376px;
    max-width: 100%;
    height: 148px;
    display: flex;
    flex-direction: column;
    padding: 15px 16px 16px 14px;
    border: 1px solid var(--vp-border);
    border-radius: 20px;
    background: var(--vp-bg);
    box-shadow: inset 0 0 50px 0 var(--vp-glow);
    font-family: Inter, var(--font-sans, sans-serif);
    font-size: 14px;
    line-height: 16px;
    overflow: hidden;
    position: relative;
  }

  .mock-chat .vp-label {
    margin-left: 2px;
    color: var(--vp-label);
  }

  .mock-chat .vp-text {
    margin: 13px 0 0 2px;
    color: var(--vp-text);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .mock-chat .vp-row {
    display: flex;
    align-items: center;
    margin-top: auto;
    /* Above the effect's layers (z 1–4). */
    position: relative;
    z-index: 5;
  }

  .mock-chat .vp-chip {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 36px;
    border-radius: 36px;
    background: var(--vp-chip-bg);
    box-shadow:
      inset 0 0 0 1px var(--vp-chip-line),
      inset 0 1px 0 0 var(--vp-chip-top),
      inset 0 0 50px 0 var(--vp-glow);
  }

  .mock-chat .vp-add {
    width: 36px;
  }

  .mock-chat .vp-add img {
    display: block;
  }

  .mock-chat .vp-go {
    margin-left: auto;
    min-width: 90px;
    padding: 0 16px;
    font-size: 13px;
    line-height: 14px;
    font-weight: 500;
    color: var(--vp-chip-text);
  }

  .mock-chat .vp-go span {
    opacity: 0.5;
  }

  .mock-icon-btn {
    width: 36px;
    height: 36px;
    border-radius: 20px;
    border: none;
    background: var(--c-mock-bg);
    box-shadow:
      inset 0 0 0 1px var(--c-mock-border),
      inset 0 0 50px 0 var(--c-mock-glow);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .mock-icon-btn-square {
    width: 12px;
    height: 12px;
    border-radius: 2px;
    background: var(--c-mock-square);
  }

  /* ─── Mock UI: Search bar ──────────────────────────────────── */

  .mock-search {
    width: 366px;
    max-width: 100%;
    height: 42px;
    border-radius: 64px;
    overflow: hidden;
    position: relative;
  }

  .mock-search-inner {
    position: absolute;
    inset: 0;
    border-radius: 20px;
    border: none;
    background: var(--c-mock-bg);
    box-shadow:
      inset 0 0 0 1px var(--c-mock-border),
      inset 0 0 50px 0 var(--c-mock-glow);
    display: flex;
    align-items: center;
    padding: 0 13px;
    gap: 10px;
  }

  .mock-search svg {
    width: 20px;
    height: 20px;
    flex-shrink: 0;
    opacity: 0.4;
  }

  .mock-search span {
    font-size: 15px;
    line-height: 18px;
    color: var(--c-mock-search-text);
  }
</style>
