<script lang="ts">
  import { streamFrames, receiveOutcome } from '#lib/interactive/adapters/swp.js';
  import { InteractiveRuntime } from '#lib/interactive/runtime/index.js';
  import { chatVersion, type UIFrame } from '#lib/interactive/protocol/index.js';
  import InteractiveRenderer from '#lib/interactive/renderer/InteractiveRenderer.svelte';

  let { paused }: { paused?: boolean } = $props();
  const id = 'stock';
  const runtime = new InteractiveRuntime(id, {}, chatVersion);
  let started = $state(false);
  function accept(status: 'running' | 'completed', data: UIFrame) {
    if (!receiveOutcome(runtime, { status, data, refs: [id] })) runtime.interrupt('error');
  }
  async function receive() {
    started = true;
    const action = {
      id,
      signal: new AbortController().signal,
      running: (frame: UIFrame) => accept('running', frame)
    };
    const source = [
      '今日库存净增加 12 箱。\n',
      '@ui {"type":"bars","label":"库存变化","unit":"箱","items":[{"label":"入库","value":20},{"label":"出库","value":-8}]}'
    ];
    try {
      accept('completed', await streamFrames(action, source, chatVersion));
    } catch {
      runtime.interrupt('error');
    }
  }
</script>

{#if started}
  <InteractiveRenderer {runtime} {paused} />
{:else}
  <div class="sample-controls">
    <span>库存变化 · 本地示例</span>
    <button type="button" onclick={receive}>接收回答</button>
  </div>
{/if}
