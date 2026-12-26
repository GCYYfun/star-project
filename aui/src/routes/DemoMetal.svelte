<script lang="ts">
  import { MetalFx, MetalFxDemo } from '#lib';
  import Check from '@lucide/svelte/icons/check';
  import Sparkles from '@lucide/svelte/icons/sparkles';
  import type { DemoProps } from './demos.js';
  let { settings: s, paused, mini = false }: DemoProps = $props();
  let selected = $state(false);
  const variant = $derived(mini ? 'circle' : s.metal);
  const metal = $derived({ preset: s.material, paused, strength: s.strength, bend: s.bend });
</script>

<div class={['metals', { mini }]}>
  {#if variant === 'button'}
    <MetalFx {...metal} variant="button" disableGlow={!s.glow} innerShadow>
      <button aria-label="切换选中状态" aria-pressed={selected} onclick={() => (selected = !selected)}>
        {#if selected}<Check size={22} />{:else}<Sparkles size={19} />{/if}
        {selected ? 'Selected' : 'Generate'}
      </button>
    </MetalFx>
  {:else}
    <MetalFxDemo {...metal} {variant} reflection={s.reflection} glow={s.glow} />
  {/if}
</div>

<style>
  .metals,
  button {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 11px;
  }
  .metals {
    min-width: 0;
    width: min(94%, 448px);
  }
  .mini {
    width: min(94%, 232px);
  }
  button {
    height: 58px;
    width: 178px;
    justify-content: center;
    border-radius: 44px;
    font-weight: 530;
    font-size: 17px;
    transition: opacity 0.25s;
  }
  button:hover {
    opacity: 0.78;
  }
</style>
