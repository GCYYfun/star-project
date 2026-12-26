<script lang="ts">
  import ModelStage, { type ShowcaseProps } from './ModelStage.svelte';
  import MagneticScreen from './MagneticScreen.svelte';
  let { paused = $bindable(), ...props }: ShowcaseProps = $props();
</script>

<ModelStage {...props} bind:paused height={520}>
  {#snippet children(width, still)}
    <MagneticScreen {width} {still} />
  {/snippet}
</ModelStage>
