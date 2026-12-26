<script lang="ts">
  import { MagneticUI } from '#lib';
  let { paused }: { paused?: boolean } = $props();
  let x = $state(0.4);
</script>

<MagneticUI {x} {paused} />
<label>磁极位置 <input type="range" min="0" max="1" step="0.01" bind:value={x} /></label>
