<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { ChatComposer, Dictation, VoiceMode, thinkingLevels, type ReasoningLevel } from '#lib';

  let { paused, initial = 'empty' }: { paused?: boolean; initial?: 'empty' | 'draft' | 'sending' } =
    $props();
  const prompt = '明天上午有哪些空闲时段？';
  let composer = $state<ReturnType<typeof ChatComposer>>();
  let file = $state<File>();
  let picker: HTMLInputElement;
  let value = $state(untrack(() => (initial === 'draft' ? prompt : '')));
  let reasoning = $state<ReasoningLevel>('standard');
  let mode = $state<'text' | 'dictation' | 'voice'>('text');
  let sent = $state(untrack(() => (initial === 'sending' ? prompt : '')));
  let effort = $state<ReasoningLevel>('standard');
  let busy = $state(untrack(() => initial === 'sending'));
  let speaking = $state(false);
  let timer: number | undefined;
  function stop() {
    clearTimeout(timer);
    busy = false;
  }
  function send(text: string, level: ReasoningLevel) {
    sent = [file?.name, text.trim()].filter(Boolean).join('\n');
    file = undefined;
    effort = level;
    value = '';
    busy = true;
    timer = window.setTimeout(stop, 1800);
  }
  function restore() {
    mode = 'text';
    speaking = false;
    composer?.focus();
  }
  onDestroy(() => clearTimeout(timer));
</script>

{#snippet speech()}
  {#if mode === 'dictation'}
    <Dictation
      status="review"
      simulated
      {paused}
      text={prompt}
      onConfirm={(text) => {
        value += text;
        restore();
      }}
      onCancel={restore}
      onFinish={restore}
    />
  {:else}
    <VoiceMode
      simulated
      {paused}
      status={speaking ? 'speaking' : 'ready'}
      text={speaking ? prompt : ''}
      reply={speaking ? '上午十点至十一点有空。' : ''}
      onSample={() => (speaking = true)}
      onInterrupt={() => (speaking = false)}
      onEnd={restore}
    />
  {/if}
{/snippet}

{#if sent}
  <div class="sent" role="status">
    <p>{sent}</p>
    <small>{thinkingLevels[effort]} · {busy ? '正在回复' : '已发送'}</small>
  </div>
{/if}
{#snippet attachment()}
  <div class="attachment">
    {file?.name}
    <button
      aria-label="移除附件"
      type="button"
      onclick={() => {
        file = undefined;
        composer?.focus();
      }}
    >
      ×
    </button>
  </div>
{/snippet}
<input
  type="file"
  hidden
  bind:this={picker}
  onchange={() => {
    file = picker.files?.[0];
    picker.value = '';
    composer?.focus();
  }}
/>
<ChatComposer
  bind:this={composer}
  bind:value
  bind:reasoning
  onAttach={() => picker.click()}
  attachment={file ? attachment : undefined}
  {busy}
  {paused}
  onSend={send}
  onDictate={() => (mode = 'dictation')}
  onVoice={() => (mode = 'voice')}
  onStop={stop}
  panel={mode === 'text' ? undefined : speech}
/>

<style>
  .attachment {
    display: flex;
    align-items: center;
    gap: 12px;
    width: fit-content;
    box-sizing: border-box;
    max-width: calc(100% - 20px);
    overflow-wrap: anywhere;
    border-radius: 12px;
    padding: 6px 8px 6px 12px;
    background: #8882;
    font-size: 13px;
    margin: 6px 10px;
  }
  .attachment button {
    border: none;
    border-radius: 50%;
    cursor: pointer;
    width: 28px;
    height: 28px;
    background: #8882;
    font-size: 18px;
    color: inherit;
    flex: none;
  }
  .sent {
    text-align: right;
    margin-bottom: 16px;
  }
  p {
    margin: 0 0 4px auto;
    border-radius: 18px;
    padding: 9px 15px;
    background: #8882;
    width: fit-content;
    max-width: 85%;
    text-align: start;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  small {
    font-size: 12px;
    color: color-mix(in srgb, currentColor 70%, transparent);
  }
</style>
