<script lang="ts">
  import Anchor from '@lucide/svelte/icons/anchor';
  import Orbit from '@lucide/svelte/icons/orbit';
  import Sailboat from '@lucide/svelte/icons/sailboat';
  let { id }: { id: string } = $props();
</script>

<span class="avatar" class:amber={id === 'keeper'} class:sea={id === 'ferryman'} aria-hidden="true">
  {#if id === 'assistant'}
    <Orbit size={22} strokeWidth={1.7} />
  {:else if id === 'keeper'}
    <Sailboat size={21} strokeWidth={1.7} />
  {:else}
    <Anchor size={21} strokeWidth={1.7} />
  {/if}
</span>
