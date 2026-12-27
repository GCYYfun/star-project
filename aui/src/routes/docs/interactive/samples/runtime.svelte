<script lang="ts">
  import { InteractiveRuntime } from '#lib/interactive/runtime/index.js';
  import { baseVersion } from '#lib/interactive/protocol/index.js';
  import InteractiveRenderer from '#lib/interactive/renderer/InteractiveRenderer.svelte';

  let { paused }: { paused?: boolean } = $props();
  const runtime = new InteractiveRuntime('review', {
    intervals: {
      free: [
        { id: 'tue', label: '周二', start: 840, end: 900, detail: '周二 14:00 一起评审初稿，可以吗？' },
        { id: 'wed', label: '周三', start: 600, end: 660, detail: '周三 10:00 一起评审初稿，可以吗？' }
      ]
    }
  });
  runtime.receive({
    answerId: 'review',
    version: baseVersion,
    revision: 1,
    status: 'streaming',
    blocks: [
      { type: 'intervals', id: 'slot', label: '共同空档 · 北京时间', dataRef: 'free' },
      { type: 'detail', label: '邀请草稿', selection: 'slot' }
    ]
  });
</script>

<InteractiveRenderer {runtime} {paused} />
<div class="sample-controls">
  <details>
    <summary>查看纯文本</summary>
    <output style="white-space: pre-line">{$runtime.text}</output>
  </details>
  {#if $runtime.status === 'streaming'}
    <button type="button" onclick={() => runtime.interrupt('stopped')}>停止接收</button>
  {:else}
    <span>接收已停止，保留上次选择。</span>
  {/if}
</div>

<style>
  details[open] {
    width: 100%;
  }
  summary {
    cursor: pointer;
  }
  output {
    display: block;
    margin-top: 12px;
    line-height: 1.7;
  }
</style>
