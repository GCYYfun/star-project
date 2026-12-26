<script lang="ts">
  import { VoiceBeamDemo } from '#lib';
  let { paused }: { paused?: boolean } = $props();
</script>

<VoiceBeamDemo type="default" theme="auto" look="dither" {paused} />
