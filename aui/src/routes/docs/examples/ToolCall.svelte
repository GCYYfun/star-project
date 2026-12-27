<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { ToolCall, type ToolCallStatus } from '#lib';
  let { paused, initial = 'error' }: { paused?: boolean; initial?: ToolCallStatus } = $props();
  let status = $state<ToolCallStatus>(untrack(() => initial));
  let timer: number | undefined;
  function search() {
    if (status !== 'error') return;
    status = 'running';
    timer = window.setTimeout(() => (status = 'success'), 1400);
  }
  onDestroy(() => clearTimeout(timer));
</script>

<ToolCall
  name="搜索组件库"
  {status}
  input="语音反馈"
  output="VoiceBeam · VoiceRing · VoiceOrb"
  error="搜索超时，请重试。"
  {paused}
  open
  onRetry={search}
/>
