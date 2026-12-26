<script lang="ts">
  import { untrack } from 'svelte';
  import sparkles from './assets/sparkles.svg';
  let { text, quiet }: { text: string; quiet: boolean } = $props();
  let shown = $state(untrack(() => text));
  let phase = $state<'idle' | 'out' | 'in'>('idle');
  $effect(() => {
    const label = text;
    if (label === shown) return;
    if (quiet) {
      shown = label;
      phase = 'idle';
      return;
    }
    phase = 'out';
    const timer = setTimeout(() => {
      shown = label;
      phase = 'in';
    }, 150);
    return () => clearTimeout(timer);
  });
</script>

<span class={['aui-dw-text', phase !== 'idle' && 'is-' + phase]}>
  {#if shown === 'Rewrite'}
    <img src={sparkles} width={20} height={20} alt="" />
  {:else if shown.endsWith('...')}
    <svg
      class="aui-dw-spinner"
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="10" cy="10" r="9" stroke="#BFBFBF" stroke-width="2" />
      <path d="M10 1A9 9 0 0 1 18.56 12.78" stroke="#000000" stroke-width="2" stroke-linecap="round" />
    </svg>
  {/if}
  {shown}
</span>
