<script lang="ts">
  import { createInteractiveStream } from '#lib/interactive/index.js';
  import InteractiveRenderer from '#lib/interactive/renderer/InteractiveRenderer.svelte';

  let { paused }: { paused?: boolean } = $props();
  const answer = createInteractiveStream('wave-1');
  answer.push(
    '@ui {"type":"slider","id":"f","label":"频率","min":1,"max":6,"step":1,"initial":2,"unit":"Hz"}\n'
  );
  answer.push(
    '@ui {"type":"plot","label":"振幅随时间的变化 · 秒","domain":[0,2],"range":[-1,1],"value":["sin",["*",6.283185307179586,["*","$x","$f"]]]}\n'
  );
  answer.push('@ui {"type":"metric","label":"两秒内的周期数","value":["*",2,"$f"],"unit":"个"}');
  answer.finish();
</script>

<InteractiveRenderer runtime={answer.runtime} {paused} />
