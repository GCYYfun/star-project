<script lang="ts">
  import { createInteractiveStream } from '#lib/interactive/index.js';
  import { sceneVersion } from '#lib/interactive/protocol/index.js';
  import InteractiveRenderer from '#lib/interactive/renderer/InteractiveRenderer.svelte';

  let { paused }: { paused?: boolean } = $props();
  const answer = createInteractiveStream('circle', {}, sceneVersion);
  const runtime = answer.runtime;
  answer.push(
    [
      '@app 圆的面积',
      's.r = slider("radius", "半径", 20, 100, 5, s.r ?? 60);',
      'circle(240,150,s.r,"surface","accent",2);',
      'line(240,150,240+s.r,150,"accent",2);',
      'text(240+s.r/2,134,String(s.r),"ink",14,"center");',
      '@show 调节半径，改变圆的大小。',
      ''
    ].join('\n')
  );
  function extend() {
    answer.push('metric("面积", Math.round(Math.PI * s.r * s.r));\n@end\n');
    answer.finish();
  }
</script>

<InteractiveRenderer {runtime} {paused} />
{#if $runtime.status === 'streaming'}
  <div class="sample-controls">
    <span>下一段会补充面积读数</span>
    <button type="button" onclick={extend}>接收下一段</button>
  </div>
{/if}
