<script lang="ts">
  import { LiquidSlider } from '#lib';
  let { paused }: { paused?: boolean } = $props();
  let value = $state(55);
</script>

<LiquidSlider {paused} bind:value label="音量" />
<output>{Math.round(value)}%</output>
