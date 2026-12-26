<script lang="ts">
  import { ToolCall, type ToolCallStatus } from '#lib';
  import { onDestroy } from 'svelte';
  let { paused }: { paused?: boolean } = $props();
  let status = $state<ToolCallStatus>('success');
  let open = $state(true);
  let timer: ReturnType<typeof setTimeout>;
  function search() {
    clearTimeout(timer);
    status = 'running';
    open = true;
    timer = setTimeout(() => (status = 'success'), 1400);
  }
  function fail() {
    clearTimeout(timer);
    status = 'error';
    open = true;
  }
  onDestroy(() => clearTimeout(timer));
</script>

<ToolCall
  name="搜索组件库"
  {status}
  input="Voice"
  output="VoiceBeam · VoiceRing · VoiceOrb"
  error="检索超时，请重试。"
  {paused}
  bind:open
  onRetry={search}
/>
<div class="actions">
  <button type="button" onclick={search}>运行示例</button>
  <button type="button" onclick={fail}>模拟失败</button>
</div>

<style>
  .actions {
    display: flex;
    gap: 8px;
    justify-content: center;
    margin-top: 18px;
  }
  button {
    font: inherit;
    font-size: 13px;
    color: inherit;
    background: transparent;
    border: 1px solid #8886;
    border-radius: 20px;
    padding: 8px 15px;
    cursor: pointer;
  }
</style>
