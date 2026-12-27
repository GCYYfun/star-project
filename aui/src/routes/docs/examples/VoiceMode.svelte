<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { VoiceMode, type VoiceModeStatus } from '#lib';
  let { paused, initial = 'ready' }: { paused?: boolean; initial?: VoiceModeStatus } = $props();
  let status = $state<VoiceModeStatus>(untrack(() => initial));
  let timer: number | undefined;
  let closed = $state(false);
  function interrupt() {
    clearTimeout(timer);
    status = 'ready';
  }
  function sample() {
    status = 'listening';
    timer = window.setTimeout(() => {
      status = 'thinking';
      timer = window.setTimeout(() => {
        status = 'speaking';
        timer = window.setTimeout(interrupt, 3000);
      }, 800);
    }, 1400);
  }
  onDestroy(() => clearTimeout(timer));
</script>

{#if closed}
  <button type="button" onclick={() => (closed = false)}>重新进入语音对话</button>
{:else}
  <VoiceMode
    {status}
    {paused}
    simulated
    tone="sky"
    motif="quantum"
    text={status === 'ready' ? '' : '给我的播客取个名字。'}
    reply={status === 'speaking' ? '「下楼走走」，像朋友发来的语音邀请。' : ''}
    onSample={sample}
    onInterrupt={interrupt}
    onEnd={() => {
      interrupt();
      closed = true;
    }}
  />
{/if}

<style>
  button {
    display: block;
    margin: auto;
    border-radius: 999px;
    background: #8882;
    font: inherit;
    font-size: 14px;
    color: inherit;
    cursor: pointer;
    border: none;
    padding: 10px 16px;
  }
</style>
