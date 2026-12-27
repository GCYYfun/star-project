<script lang="ts">
  import type { PageProps } from './$types';
  import Playground from '../Playground.svelte';
  import AgentPlayground from '../AgentPlayground.svelte';
  import FamilyNav from '../ui/FamilyNav.svelte';
  let { data }: PageProps = $props();
</script>

<svelte:head><title>{data.item.name} · AUI</title></svelte:head>

<div class="family">
  <FamilyNav current={data.item.slug} />
  <div class="content">
    {#key data.item.slug}
      {#if data.variants}
        <AgentPlayground entry={data.item} variants={data.variants} />
      {:else}
        <Playground entry={data.item} Demo={data.Demo} />
      {/if}
    {/key}
  </div>
</div>

<style>
  .content {
    min-width: 0;
  }
  @media (min-width: 1200px) {
    .family {
      display: grid;
      grid-template-columns: 190px minmax(0, 1fr);
      gap: clamp(28px, 3.2vw, 52px);
    }
    :global(main.wrap:has(.family)) {
      --wrap-width: 1320px;
    }
  }
</style>
