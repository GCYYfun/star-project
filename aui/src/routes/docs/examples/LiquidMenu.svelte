<script lang="ts">
  import { LiquidMenu } from '#lib';
  let { paused }: { paused?: boolean } = $props();
  const labels = ['文件', '图片', '文件夹'] as const;
  let open = $state(true);
  let selected = $state('');
</script>

<LiquidMenu bind:open {paused} {labels} onPick={(i) => (selected = labels[i])} />
<output>{selected}</output>
