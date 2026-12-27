<script lang="ts">
  import { ChatComposer, type ReasoningLevel, type XingLingTone, type XingLingMotif } from '#lib';
  import { tick } from 'svelte';
  import Mic from '@lucide/svelte/icons/mic';
  import Image from '@lucide/svelte/icons/image';
  import SpeechPanel from './SpeechPanel.svelte';
  import X from '@lucide/svelte/icons/x';
  import { usePreferences } from '../preferences.svelte.js';
  import type { CaptureMode } from './conversation.js';
  import VoiceNote from './VoiceNote.svelte';
  import MediaPreview from './MediaPreview.svelte';

  let {
    draft = $bindable(),
    reasoning = $bindable(),
    capture = $bindable(),
    tone,
    motif,
    onVoiceTurn,
    attachment = $bindable(),
    busy,
    submitted,
    send,
    stop
  }: {
    draft: string;
    reasoning: ReasoningLevel;
    capture: CaptureMode;
    tone: XingLingTone;
    motif: XingLingMotif;
    onVoiceTurn: (spoken: string) => string;
    attachment?: Blob;
    busy: boolean;
    submitted?: boolean;
    send: () => void;
    stop: () => void;
  } = $props();

  const prefs = usePreferences();
  const formats = ['image/png', 'image/jpeg', 'image/webp'];

  let stream = $state.raw<MediaStream | null>(null);
  let error = $state('');
  let input = $state<ReturnType<typeof ChatComposer>>();
  let upload = $state<HTMLInputElement>();
  let picker: HTMLDivElement;

  export async function focus() {
    await tick();
    input?.focus();
  }

  function attach(file?: File) {
    if (!file) return;
    if (!formats.includes(file.type) || !file.size) {
      error = '请选择 PNG、JPEG 或 WebP 图片';
      return;
    }
    error = '';
    attachment = file;
    focus();
  }

  function showPicker(trigger: HTMLButtonElement) {
    const box = trigger.getBoundingClientRect();
    picker.style.left = Math.min(box.left, innerWidth - 190) + 'px';
    picker.style.bottom = innerHeight - box.top + 10 + 'px';
    picker.showPopover();
  }
</script>

{#snippet panel()}
  {#if capture === 'note'}
    <VoiceNote
      onStream={(next) => (stream = next)}
      onSave={(audio) => (attachment = audio)}
      onActive={(active) => {
        if (!active) capture = 'text';
      }}
    />
  {:else if capture === 'dictation' || capture === 'voice'}
    <SpeechPanel
      kind={capture}
      {tone}
      {motif}
      {onVoiceTurn}
      {reasoning}
      onInsert={(text) => {
        draft += text;
      }}
      onClose={() => {
        capture = 'text';
        focus();
      }}
    />
  {/if}
{/snippet}
{#snippet preview()}
  {#if attachment}
    <div class={['preview', { photo: attachment.type.startsWith('image/') }]}>
      <MediaPreview blob={attachment} small />
      <button
        class="icon-btn"
        type="button"
        aria-label="移除附件"
        onclick={() => {
          attachment = undefined;
          focus();
        }}
      >
        <X size={16} />
      </button>
    </div>
  {/if}
{/snippet}
<ChatComposer
  bind:this={input}
  bind:value={draft}
  bind:reasoning
  {busy}
  {stream}
  paused={prefs.paused}
  panel={capture !== 'text' ? panel : undefined}
  attachment={attachment ? preview : undefined}
  onAttach={showPicker}
  onDictate={() => (capture = 'dictation')}
  onVoice={() => (capture = 'voice')}
  onSend={() => send()}
  onStop={submitted ? undefined : stop}
>
  {#snippet notice()}
    {#if error}<p role="alert">
        {error}
        <button type="button" aria-label="关闭提示" onclick={() => (error = '')}><X size={14} /></button>
      </p>{/if}
  {/snippet}
</ChatComposer>
<input
  type="file"
  hidden
  bind:this={upload}
  accept={formats.join(',')}
  onchange={({ currentTarget }) => {
    attach(currentTarget.files?.[0]);
    currentTarget.value = '';
  }}
/>

<div bind:this={picker} popover="auto" id="attachments">
  <button
    type="button"
    onclick={() => {
      picker.hidePopover();
      upload?.click();
    }}
  >
    <Image size={17} />添加图片
  </button>
  <button
    type="button"
    disabled={busy}
    onclick={() => {
      picker.hidePopover();
      error = '';
      capture = 'note';
    }}
  >
    <Mic size={17} />录制语音
  </button>
</div>

<style>
  .preview,
  p,
  [popover] button {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .preview,
  p {
    margin: 6px 10px;
  }
  .photo {
    position: relative;
    width: fit-content;
    margin-block: 8px 4px;
  }
  .photo button {
    position: absolute;
    top: -7px;
    right: -7px;
    width: 24px;
    height: 24px;
    border-radius: 50%;
    background: var(--aui-ink);
    color: Canvas;
    border: 2px solid var(--aui-panel);
  }
  .photo button:hover {
    background: var(--aui-active);
  }
  p {
    font-size: 13px;
    color: var(--muted);
  }
  [popover] {
    position: fixed;
    inset: auto;
    width: 174px;
    max-height: min(55dvh, 176px);
    background: var(--surface);
    border: 1px solid var(--line);
    color: var(--text);
    border-radius: 16px;
    padding: 6px;
    margin: 0;
    box-shadow: var(--shadow);
  }
  [popover] button {
    width: 100%;
    font-size: 14px;
    padding: 10px;
    border-radius: 10px;
  }
  [popover] button:hover {
    background: var(--hover);
  }
  [popover] button:disabled {
    opacity: 0.5;
  }
</style>
