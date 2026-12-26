<script lang="ts">
  import { VoiceOrb } from '#lib';
  let { paused }: { paused?: boolean } = $props();
  let level = $state(0.58);
</script>

<VoiceOrb type="orbit" size={170} state="listening" {level} {paused} />
<label>音量 <input type="range" bind:value={level} min="0" max="1" step="0.01" /></label>
