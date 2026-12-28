<script lang="ts">
  import ArrowUpLeft from '@lucide/svelte/icons/arrow-up-left';
  import RefreshCw from '@lucide/svelte/icons/refresh-cw';
  import { liveSuggestions } from './livePrompts.js';

  let { prompt }: { prompt: (text: string) => void } = $props();
  let offset = $state(0);
  const shown = $derived(liveSuggestions.slice(offset, offset + 3));
</script>

<div class="starters" role="group" aria-label="快捷提问">
  {#each shown as { text, label, icon: Icon } (label)}
    <button type="button" onclick={() => prompt(text)} title={text}>
      <Icon size={17} strokeWidth={1.7} />
      <span>{label}</span>
      <ArrowUpLeft size={15} strokeWidth={1.6} />
    </button>
  {/each}
  <button class="refresh" type="button" onclick={() => (offset = (offset + 3) % liveSuggestions.length)}>
    <RefreshCw size={13} />换一组
  </button>
</div>

<style>
  .starters {
    display: grid;
    min-height: 0;
    width: min(440px, 100%);
    margin-inline: auto;
  }
  button {
    display: flex;
    align-items: center;
    gap: 14px;
    text-align: left;
    padding: 0 14px;
    height: 44px;
    color: var(--muted);
    border-radius: 12px;
    font-size: 14px;
  }
  span {
    flex: 1;
    color: var(--label);
  }
  button:hover,
  button:focus-visible {
    background: var(--glass);
    color: var(--text);
  }
  button:hover span,
  button:focus-visible span {
    color: var(--text);
  }
  .refresh {
    margin: 10px auto 0;
    gap: 7px;
    font-size: 12px;
    height: 32px;
    padding: 0 10px;
  }
  @media (max-width: 580px) {
    button {
      height: 46px;
      gap: 12px;
    }
  }
  @media (max-height: 670px) {
    button {
      height: 36px;
    }
    .refresh {
      margin-top: 2px;
    }
  }
  @media (max-height: 520px) {
    .starters {
      display: none;
    }
  }
</style>
