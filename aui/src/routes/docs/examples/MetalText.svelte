<script lang="ts">
  import { MetalText } from '#lib';
  let { paused }: { paused?: boolean } = $props();
</script>

<MetalText font="600 42px/1.2 sans-serif" color="#dddddd" glow {paused}>Aurora</MetalText>
