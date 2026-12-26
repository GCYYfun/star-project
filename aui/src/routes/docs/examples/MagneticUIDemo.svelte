<script lang="ts">
  import { MagneticUIDemo } from '#lib';
  let { paused }: { paused?: boolean } = $props();
</script>

<MagneticUIDemo {paused} />
