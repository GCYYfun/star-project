<script lang="ts">
  import ModelStage, { type ShowcaseProps } from './ModelStage.svelte';
  import Checkout from './Checkout.svelte';
  let { paused = $bindable(), ...props }: ShowcaseProps = $props();
</script>

<ModelStage {...props} bind:paused height={520}>
  {#snippet children(width, still)}<Checkout w={width} {still} />{/snippet}
</ModelStage>
