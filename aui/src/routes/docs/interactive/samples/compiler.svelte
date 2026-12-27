<script lang="ts">
  import { StreamingCompiler } from '#lib/interactive/compiler.js';
  import { InteractiveRuntime } from '#lib/interactive/runtime/index.js';
  import InteractiveRenderer from '#lib/interactive/renderer/InteractiveRenderer.svelte';

  let { paused }: { paused?: boolean } = $props();
  const compiler = new StreamingCompiler('copies');
  const runtime = new InteractiveRuntime('copies');
  const first = compiler.push(
    '@ui {"type":"slider","id":"n","label":"印刷份数","min":1,"max":10,"step":1,"initial":3,"unit":"份"}\n'
  );
  if (first) runtime.receive(first);

  // 此时声明尚未闭合，不会产生新帧。
  compiler.push('@ui {"type":"metric","label":"总页数",');
  function finish() {
    const last = compiler.finish('complete', '"value":["*","$n",24],"unit":"页"}');
    if (last) runtime.receive(last);
  }
</script>

<InteractiveRenderer {runtime} {paused} />
{#if $runtime.status === 'streaming'}
  <div class="sample-controls">
    <span>每份 24 页</span>
    <button type="button" onclick={finish}>接收剩余内容</button>
  </div>
{/if}
