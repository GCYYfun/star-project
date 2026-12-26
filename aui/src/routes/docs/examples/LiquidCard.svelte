<script lang="ts">
  import { LiquidCard } from '#lib';
  let { paused }: { paused?: boolean } = $props();
</script>

<LiquidCard title="Field Notes" detail="12 files" {paused} />
