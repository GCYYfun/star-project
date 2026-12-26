<script lang="ts">
  import { BorderBeamDemo } from '#lib';
  let { paused }: { paused?: boolean } = $props();
</script>

<BorderBeamDemo size="line" look="glow" {paused} />
