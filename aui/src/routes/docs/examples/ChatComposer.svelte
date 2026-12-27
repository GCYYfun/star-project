<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import {
    ChatComposer,
    Dictation,
    VoiceMode,
    thinkingLevels,
    createAttachmentUploads,
    type AttachmentUploader,
    type ReasoningLevel
  } from '#lib';

  let {
    paused,
    initial = 'upload'
  }: {
    paused?: boolean;
    initial?: 'empty' | 'draft' | 'attachments' | 'upload' | 'preview' | 'sending';
  } = $props();
  const prompt = '明天上午有哪些空闲时段？';
  let composer = $state<ReturnType<typeof ChatComposer>>();
  const simulate = untrack(() => initial === 'upload');
  const preview = untrack(() => initial === 'preview');
  const sample = untrack(() => initial === 'attachments' || preview || simulate)
    ? [
        new File(['# 夏日特刊\n\n排版、配图和校对。'], '项目计划.md', { type: 'text/markdown' }),
        new File(['事项,日期\n封面,周一\n校对,周五'], '排期.csv', { type: 'text/csv' })
      ]
    : [];
  if (preview) {
    const photos = ['#135a66', '#784879', '#b85739'].map((color, index) => {
      const sky = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 240 300">
        <defs><linearGradient id="a" x2="0" y2="1">
          <stop stop-color="${color}"/><stop offset="1" stop-color="#ffd997"/>
        </linearGradient></defs>
        <path fill="url(#a)" d="M0 0H240V300H0Z"/>
        <circle cx="${70 + index * 50}" cy="${92 + index * 24}" r="34" fill="#fff2c8"/>
        <path fill="${color}" d="M0 155Q110 164 240 255V300H0Z"/>
        <path fill="#181b37" d="M0 251Q110 154 240 186V300H0Z"/>
      </svg>`;
      return new File([sky], '封面 ' + (index + 1) + '.svg', { type: 'image/svg+xml' });
    });
    sample.unshift(...photos);
  }
  if (simulate || preview)
    sample.push(new File(['{"width":1280}'], '封面.json', { type: 'application/json' }));
  let files = $state<File[]>(sample);

  // 替换为应用的上传请求。这里让第二份示例文件在第一次传输时失败。
  const upload: AttachmentUploader = (file, { report, signal, attempt }) =>
    new Promise((resolve, reject) => {
      let step = 0;
      const count = attempt > 1 ? 22 : 32 + Math.max(0, sample.indexOf(file)) * 14;
      const timer = window.setInterval(() => {
        step++;
        if (file === sample[1] && attempt === 1 && step === 25) {
          clearInterval(timer);
          reject(new Error('示例连接中断'));
        } else if (step >= count) {
          clearInterval(timer);
          resolve();
        } else report(step / count);
      }, 100);
      signal.addEventListener(
        'abort',
        () => {
          clearInterval(timer);
          reject(signal.reason);
        },
        { once: true }
      );
    });
  const uploads = simulate ? createAttachmentUploads(() => files, upload) : undefined;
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
  {uploads}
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
