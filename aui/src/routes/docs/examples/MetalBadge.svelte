<script lang="ts">
  import { MetalBadge } from '#lib';
  let { paused }: { paused?: boolean } = $props();
</script>

<MetalBadge {paused}>Pro</MetalBadge>
