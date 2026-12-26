<script lang="ts">
  import { ThinkingOrbLabel } from '#lib';
  let { paused }: { paused?: boolean } = $props();
</script>

<ThinkingOrbLabel state="searching" label="Searching…" {paused} />
