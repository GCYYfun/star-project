<script lang="ts">
  import ModelStage, { type ShowcaseProps } from './ModelStage.svelte';
  import Direction from './Direction.svelte';
  let { paused = $bindable(), ...props }: ShowcaseProps = $props();
</script>

<ModelStage {...props} bind:paused height={760}>
  {#snippet children(width, still)}<Direction w={width} {still} />{/snippet}
</ModelStage>
