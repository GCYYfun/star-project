<script lang="ts">
  import { VoiceRingDemo } from '#lib';
  let { paused }: { paused?: boolean } = $props();
</script>

<VoiceRingDemo level={0.85} {paused} />
