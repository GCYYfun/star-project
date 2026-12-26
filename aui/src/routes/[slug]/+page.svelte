<script lang="ts">
  import type { PageProps } from './$types';
  import Playground from '../Playground.svelte';
  let { data }: PageProps = $props();
</script>

<svelte:head><title>{data.item.name} · AUI</title></svelte:head>
{#key data.item.slug}
  <Playground entry={data.item} Demo={data.Demo} />
{/key}
