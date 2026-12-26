<script module lang="ts">
  import type { MetalFxProps } from '../engines/metal-fx/types.js';
  export type MetalFxDemoProps = Pick<MetalFxProps, 'preset' | 'paused' | 'strength' | 'bend'> & {
    variant?: 'composer' | 'badge' | 'circle' | 'text';
    glow?: boolean;
    reflection?: boolean;
    value?: string;
    onSend?: (value: string) => void;
  };
</script>

<script lang="ts">
  import MetalFx from '../MetalFx.svelte';
  import MetalText from '../MetalText.svelte';
  import MetalBadge from '../MetalBadge.svelte';
  import { attachMetalTextReflection } from '../engines/metal-fx/textReflection.js';
  let {
    variant = 'circle',
    preset = 'chromatic',
    paused,
    strength,
    bend = true,
    glow,
    reflection = true,
    value = $bindable(''),
    onSend
  }: MetalFxDemoProps = $props();

  const isButton = $derived(variant === 'circle' || variant === 'composer');
  // The public send buttons run at 90% of the demo's 0.9 baseline.
  const material = $derived({ preset, paused, strength: strength ?? (isButton ? 0.9 * 0.9 : 0.9) });
  let neighbour = $state<HTMLElement>();
  let plan = $state<HTMLSpanElement>();
  const targets = $derived(reflection && neighbour ? [neighbour] : undefined);
  const glyphs = $derived(reflection && plan ? [{ ref: plan, strength: 0.64 }] : undefined);
</script>

{#snippet send(composer: boolean)}
  <MetalFx
    {...material}
    theme="dark"
    variant="circle"
    innerShadow
    {bend}
    disableGlow={glow === false}
    reflectionTargets={targets}
  >
    <button
      type="button"
      class={composer ? 'mx-circle mx-circle--send' : 'metal-pill metal-pill--circle metal-pill--send'}
      aria-label="发送"
      onclick={() => onSend?.(value)}
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <line x1="12" y1="19" x2="12" y2="5" />
        <polyline points="5 12 12 5 19 12" />
      </svg>
    </button>
  </MetalFx>
{/snippet}

{#snippet chip(label: string)}
  <span>{label}</span>
  <svg
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    stroke-width="1.5"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d="M7 11L10 8L7 5" />
  </svg>
{/snippet}

<div class="aui-metal-sample" data-variant={variant}>
  {#if variant === 'composer'}
    <div class="mx-chat">
      <textarea
        class="mx-chat-input mx-chat-input--short"
        placeholder="Build anything..."
        rows={1}
        spellcheck={false}
        aria-label="Build anything..."
        bind:value></textarea>
      <div class="mx-chat-bottom">
        <div class="mx-plus">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
        </div>
        <div class="mx-spacer"></div>
        <div class="mx-chip">{@render chip('Agent')}</div>
        <div class="mx-chip" bind:this={neighbour}>{@render chip('Auto')}</div>
        {@render send(true)}
      </div>
    </div>
  {:else if variant === 'badge'}
    <div class="mx-card-line mx-card-line--live">
      <span class="mx-live">Live mode</span>
      <MetalBadge {...material} theme="dark">New</MetalBadge>
    </div>
  {:else if variant === 'text'}
    <div class="mx-card-line mx-card-line--plan">
      <span class="mx-plan" bind:this={plan} {@attach attachMetalTextReflection}>Plan</span>
      <MetalText
        {...material}
        theme="dark"
        font="500 24px/1.2 Inter, sans-serif"
        color="#E2E2E2"
        reflectionTargets={glyphs}
        glow={glow ?? false}
      >
        Pro
      </MetalText>
    </div>
  {:else}
    <div class="metal-stage-row">
      <label class="metal-search" bind:this={neighbour}>
        <svg
          viewBox="0 0 18 18"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <circle cx="8" cy="8" r="6" /><path d="m16 16-3.5-3.5" />
        </svg>
        <input type="search" placeholder="Search" spellcheck={false} aria-label="搜索" bind:value />
      </label>
      {@render send(false)}
    </div>
  {/if}
</div>

<style>
  .aui-metal-sample {
    min-width: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    max-width: 100%;
    font-family: Inter, sans-serif;
    --font-sans: Inter, sans-serif;
    --text: #fff;
    color: var(--text);
  }
  .aui-metal-sample :global(*) {
    box-sizing: border-box;
  }
  .aui-metal-sample[data-variant='composer'] {
    width: 448px;
  }
  .aui-metal-sample[data-variant='circle'] {
    width: 232px;
  }
  .aui-metal-sample input {
    margin: 0;
  }
  .aui-metal-sample textarea {
    margin: 0 0 16px;
  }
  .aui-metal-sample textarea:focus-visible,
  .aui-metal-sample input:focus-visible {
    outline: 1px solid #8590a5;
    outline-offset: 4px;
    border-radius: 4px;
  }
  .mx-chat {
    width: 448px;
    max-width: 100%;
    border-radius: 20px;
    background: rgba(29, 29, 29, 0.7);
    padding: 20px 16px 16px;
    display: flex;
    flex-direction: column;
  }
  .mx-chat-input {
    border: none;
    background: transparent;
    color: var(--text);
    font-family: var(--font-sans);
    font-size: 14px;
    line-height: 16px;
    outline: none;
    width: 100%;
    padding: 0;
    margin-bottom: 16px;
    resize: none;
    overflow: hidden;
  }
  .mx-chat-input::placeholder {
    color: #4e4e4e;
  }
  .mx-chat-bottom {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-top: auto;
  }
  .mx-spacer {
    flex: 1;
  }
  .mx-plus {
    width: 36px;
    height: 36px;
    min-width: 36px;
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.04);
    box-shadow:
      inset 0 0 0 1px rgba(255, 255, 255, 0.02),
      inset 0 1px 0 0 rgba(255, 255, 255, 0.04);
    color: #caccd2;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: default;
  }
  .mx-chip {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 36px;
    padding: 0 10px 0 14px;
    border-radius: 50px;
    background: rgba(255, 255, 255, 0.04);
    box-shadow:
      inset 0 0 0 1px rgba(255, 255, 255, 0.02),
      inset 0 1px 0 0 rgba(255, 255, 255, 0.04);
    color: #caccd2;
    font-size: 12px;
    line-height: 14px;
    cursor: default;
  }
  .mx-chip svg {
    width: 16px;
    height: 16px;
    color: #8e8e8e;
    transform: rotate(90deg);
  }
  .mx-circle {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    border: 1px solid rgba(44, 47, 54, 0.52);
    border-radius: 50%;
    background: #1d1d1d;
    box-shadow: inset 0 0 50px 0 rgba(255, 255, 255, 0.02);
    color: #f8f8f8;
    cursor: pointer;
    padding: 0;
  }
  .mx-chat-input--short {
    width: 70%;
  }
  .mx-circle--send {
    cursor: default;
  }
  .mx-card-line {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .mx-card-line--plan {
    align-items: baseline;
    gap: 6px;
  }
  .mx-plan {
    font:
      500 24px/1.2 Inter,
      var(--font-sans),
      sans-serif;
    color: rgba(153, 153, 153, 0.6);
    white-space: nowrap;
  }
  .mx-live {
    font:
      400 20px/1.2 Inter,
      var(--font-sans),
      sans-serif;
    color: #999999;
    white-space: nowrap;
  }
  .metal-pill--send {
    cursor: default;
  }

  .metal-stage-row {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .metal-search {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 180px;
    height: 40px;
    border-radius: 999px;
    padding: 10px 8px 10px 12px;
    background: #1d1d1d;
    border: 1px solid rgba(44, 47, 54, 0.52);
    box-shadow: inset 0 0 50px 0 rgba(255, 255, 255, 0.02);
    color: #f8f8f8;
    font-size: 14px;
    font-weight: 500;
    cursor: text;
  }
  .metal-search svg {
    width: 18px;
    height: 18px;
    flex-shrink: 0;
    stroke: #8b8b8b;
    fill: none;
  }
  .metal-search input {
    flex: 1;
    min-width: 0;
    border: 0;
    background: transparent;
    font: inherit;
    color: inherit;
    outline: none;
  }
  .metal-search input::placeholder {
    color: currentColor;
    opacity: 0.3;
  }
  .metal-pill {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 140px;
    height: 40px;
    padding: 0;
    border-radius: 999px;
    background: #1d1d1d;
    border: 1px solid rgba(44, 47, 54, 0.52);
    box-shadow: inset 0 0 50px 0 rgba(255, 255, 255, 0.02);
    color: #f8f8f8;
    font-family: inherit;
    font-size: 14px;
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
  }
  .metal-pill--circle {
    width: 40px;
  }
  .metal-pill svg {
    width: 16px;
    height: 16px;
    display: block;
  }

  .metal-stage-row {
    width: 100%;
  }
  .metal-stage-row,
  .metal-search {
    min-width: 0;
  }
  .metal-search {
    flex: 1;
  }
  .mx-chat {
    container-type: inline-size;
  }
  @container (max-width:265px) {
    .mx-chat-bottom {
      gap: 6px;
    }
    .mx-chip {
      padding: 0 6px;
    }
  }
  @container (max-width:209px) {
    .mx-chat-bottom .mx-chip:nth-child(3) {
      display: none;
    }
  }
</style>
