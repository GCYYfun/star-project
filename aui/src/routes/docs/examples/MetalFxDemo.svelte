<script lang="ts">
  import { MetalFxDemo } from '#lib';
  let { paused }: { paused?: boolean } = $props();
  let value = $state('');
  let message = $state('');
</script>

<MetalFxDemo
  variant="circle"
  bind:value
  {paused}
  onSend={(text) => {
    message = text;
    value = '';
  }}
/>
{#if message}<output>{message}</output>{/if}
