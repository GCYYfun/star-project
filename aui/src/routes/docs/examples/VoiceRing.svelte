<script lang="ts">
  import { VoiceRing } from '#lib';
  let { paused }: { paused?: boolean } = $props();
  let level = $state(0.72);
  let direction = $state(0);
</script>

<VoiceRing type="ring" size={176} state="listening" {direction} {level} {paused} />
<label>方向 <input type="range" min="-1" max="1" step="0.01" bind:value={direction} /></label><label>
  音量 <input type="range" min="0" max="1" step="0.01" bind:value={level} />
</label>
