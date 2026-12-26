<script lang="ts">
  import { VoicePositionDemo } from '#lib';
  let { paused }: { paused?: boolean } = $props();
</script>

<VoicePositionDemo {paused} />
