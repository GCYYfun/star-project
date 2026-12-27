<script lang="ts">
  import {
    ChatComposer,
    type AttachmentUploads,
    type ChatComposerProps,
    type ReasoningLevel,
    type XingLingTone,
    type XingLingMotif
  } from '#lib';
  import { tick } from 'svelte';
  import Mic from '@lucide/svelte/icons/mic';
  import CloudUpload from '@lucide/svelte/icons/cloud-upload';
  import { uploadExample } from './uploads.js';
  import Paperclip from '@lucide/svelte/icons/paperclip';
  import SpeechPanel from './SpeechPanel.svelte';
  import { usePreferences } from '../preferences.svelte.js';
  import type { CaptureMode } from './conversation.js';
  import VoiceNote from './VoiceNote.svelte';

  let {
    draft = $bindable(),
    reasoning = $bindable(),
    capture = $bindable(),
    tone,
    motif,
    onVoiceTurn,
    files = $bindable(),
    uploads,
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
    files: File[];
    uploads: AttachmentUploads;
    busy: boolean;
    submitted?: boolean;
    send: ChatComposerProps['onSend'];
    stop: () => void;
  } = $props();

  const prefs = usePreferences();

  let stream = $state.raw<MediaStream | null>(null);
  let input = $state<ReturnType<typeof ChatComposer>>();
  let picker: HTMLDivElement;

  export async function focus() {
    await tick();
    input?.focus();
  }

  function saveRecording(audio: Blob) {
    const extension = audio.type.includes('mp4') ? 'm4a' : audio.type.includes('ogg') ? 'ogg' : 'webm';
    files = [...files, new File([audio], '语音消息.' + extension, { type: audio.type })];
    void focus();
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
      onSave={saveRecording}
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
<ChatComposer
  bind:this={input}
  bind:value={draft}
  bind:reasoning
  {busy}
  {stream}
  paused={prefs.paused}
  panel={capture !== 'text' ? panel : undefined}
  bind:files
  {uploads}
  onAttach={showPicker}
  onDictate={() => (capture = 'dictation')}
  onVoice={() => (capture = 'voice')}
  onSend={send}
  onStop={submitted ? undefined : stop}
/>

<div bind:this={picker} popover="auto" id="attachments">
  <button
    type="button"
    onclick={() => {
      picker.hidePopover();
      input?.chooseFiles();
    }}
  >
    <Paperclip size={17} />添加图片或文件
  </button>
  <button
    type="button"
    disabled={busy}
    onclick={() => {
      picker.hidePopover();
      capture = 'note';
    }}
  >
    <Mic size={17} />录制语音
  </button>
  <button
    type="button"
    title="同时模拟三个附件上传，其中一项首次失败"
    onclick={() => {
      picker.hidePopover();
      files = [...files, ...uploadExample()];
      void focus();
    }}
  >
    <CloudUpload size={17} />模拟多附件上传
  </button>
</div>

<style>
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
    display: flex;
    align-items: center;
    gap: 10px;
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
