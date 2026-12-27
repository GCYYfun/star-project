<script lang="ts">
  import { createInteractiveStream } from '#lib/interactive/index.js';
  import { createStateAdapter } from '#lib/interactive/state/index.js';
  import InteractiveRenderer from '#lib/interactive/renderer/InteractiveRenderer.svelte';

  let { paused }: { paused?: boolean } = $props();
  const answer = createInteractiveStream('workshop');
  answer.push(
    '@ui {"type":"slider","id":"seats","label":"参加人数","min":2,"max":20,"step":2,"initial":6,"unit":"人"}\n'
  );
  answer.push('@ui {"type":"metric","label":"两人一组","value":["/","$seats",2],"unit":"组"}');
  answer.finish();

  const groups = createStateAdapter(
    answer.runtime.state,
    ({ items }) => items.find((item) => item.type === 'metric')?.display
  );
</script>

<InteractiveRenderer runtime={answer.runtime} {paused} />
<p class="sample-controls">
  <span>备料清单</span>
  <output>为 {$groups} 准备材料，每组一套。</output>
</p>
