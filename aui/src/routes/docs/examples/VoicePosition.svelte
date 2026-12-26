<script lang="ts">
  import { VoicePosition } from '#lib';
  let { paused }: { paused?: boolean } = $props();
  let angle = $state(30);
</script>

<VoicePosition {angle} {paused} distance={1.6} level={0.8} />
<label>方向 <input type="range" min="-90" max="90" bind:value={angle} /> {angle}°</label>
