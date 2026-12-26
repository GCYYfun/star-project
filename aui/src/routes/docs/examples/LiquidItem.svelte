<script lang="ts">
  import { Liquid, LiquidItem } from '#lib';
  let { paused }: { paused?: boolean } = $props();
  let active = $state(1);
</script>

<Liquid {paused} fill="#e5e5e5" style="display:flex;gap:3px">
  {#each ['左', '中', '右'] as label, index}
    <LiquidItem y={index === active ? -22 : 0} transition="smooth">
      <button type="button" aria-pressed={active === index} onclick={() => (active = index)}>
        {label}
      </button>
    </LiquidItem>
  {/each}
</Liquid>

<style>
  button {
    font: inherit;
    background: none;
    border: none;
    color: #171717;
    border-radius: 50%;
    width: 56px;
    height: 56px;
    cursor: pointer;
  }
</style>
