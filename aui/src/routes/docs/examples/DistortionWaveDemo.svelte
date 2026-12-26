<script lang="ts">
  import { DistortionWaveDemo } from '#lib';
  let { paused }: { paused?: boolean } = $props();
</script>

<DistortionWaveDemo type="center" {paused} />
