<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { ChatComposer, Dictation, type DictationStatus } from '#lib';
  let { paused, initial = 'ready' }: { paused?: boolean; initial?: DictationStatus } = $props();
  let status = $state<DictationStatus>(untrack(() => initial));
  let draft = $state('');
  let sent = $state('');
  let active = $state(true);
  let composer = $state<ReturnType<typeof ChatComposer>>();
  let timer: number | undefined;
  function cancel() {
    clearTimeout(timer);
    status = 'ready';
    active = false;
    composer?.focus();
  }
  function review() {
    clearTimeout(timer);
    status = 'review';
  }
  function sample() {
    status = 'listening';
    timer = window.setTimeout(review, 1400);
  }
  onDestroy(() => clearTimeout(timer));
</script>

{#snippet microphone()}
  <Dictation
    {status}
    {paused}
    simulated
    text={status === 'review' ? '明天上午安排一次设计评审。' : ''}
    onSample={sample}
    onFinish={review}
    onCancel={cancel}
    onConfirm={(text) => {
      draft += text;
      cancel();
    }}
  />
{/snippet}

{#if sent}<p role="status">{sent}</p>{/if}
<ChatComposer
  bind:this={composer}
  {paused}
  bind:value={draft}
  panel={active ? microphone : undefined}
  onDictate={() => (active = true)}
  onSend={(message) => {
    sent = message;
    draft = '';
  }}
/>

<style>
  p {
    margin: 0 0 14px auto;
    width: fit-content;
    max-width: 86%;
    padding: 9px 15px;
    border-radius: 18px;
    background: #8882;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
