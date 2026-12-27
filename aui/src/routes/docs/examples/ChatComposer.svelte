<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { ChatComposer, Dictation, VoiceMode, thinkingLevels, type ReasoningLevel } from '#lib';

  let {
    paused,
    initial = 'empty'
  }: { paused?: boolean; initial?: 'empty' | 'draft' | 'attachments' | 'sending' } = $props();
  const prompt = '明天上午有哪些空闲时段？';
  let composer = $state<ReturnType<typeof ChatComposer>>();
  let files = $state<File[]>(
    untrack(() =>
      initial === 'attachments'
        ? [
            new File(['# 项目计划\n\n整理访谈记录，确认下一轮排期。'], '项目计划.md', {
              type: 'text/markdown'
            }),
            new File(['事项,日期\n原型评审,周二\n体验测试,周四'], '排期.csv', { type: 'text/csv' })
          ]
        : []
    )
  );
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
  function send(text: string, level: ReasoningLevel, attachments: readonly File[]) {
    sent = [...attachments.map((file) => file.name), text.trim()].filter(Boolean).join('\n');
    files = [];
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
<ChatComposer
  bind:this={composer}
  bind:value
  bind:reasoning
  bind:files
  {busy}
  {paused}
  onSend={send}
  onDictate={() => (mode = 'dictation')}
  onVoice={() => (mode = 'voice')}
  onStop={stop}
  panel={mode === 'text' ? undefined : speech}
/>

<style>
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
    max-height: 8em;
    overflow: auto;
    text-align: start;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  small {
    font-size: 12px;
    color: color-mix(in srgb, currentColor 70%, transparent);
  }
</style>
