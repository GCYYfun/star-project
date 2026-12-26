<script lang="ts">
  import { LiquidImages } from '#lib';
  let { paused }: { paused?: boolean } = $props();
</script>

<LiquidImages
  images={['/images/melt-a.jpg', '/images/melt-b.jpg']}
  alt={['红花与眼睛', '霓虹灯下的人像']}
  {paused}
/>
