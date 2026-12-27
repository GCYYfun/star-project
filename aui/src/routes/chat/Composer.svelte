<script lang="ts">
  import { BotAvatar, VoiceBeam } from '#lib';
  import { tick } from 'svelte';
  import ArrowUp from '@lucide/svelte/icons/arrow-up';
  import Plus from '@lucide/svelte/icons/plus';
  import Mic from '@lucide/svelte/icons/mic';
  import Square from '@lucide/svelte/icons/square';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import Check from '@lucide/svelte/icons/check';
  import X from '@lucide/svelte/icons/x';
  import { usePreferences } from '../preferences.svelte.js';
  import { assistants, assistantTypes, type Assistant } from './conversation.js';
  import VoiceNote from './VoiceNote.svelte';
  import MediaPreview from './MediaPreview.svelte';

  let {
    draft = $bindable(),
    assistant = $bindable(),
    attachment = $bindable(),
    live = false,
    busy,
    send,
    stop
  }: {
    draft: string;
    assistant: Assistant;
    attachment?: Blob;
    live?: boolean;
    busy: boolean;
    send: () => void;
    stop: () => void;
  } = $props();

  const prefs = usePreferences();
  const formats = ['image/png', 'image/jpeg', 'image/webp'];
  let recording = $state(false);
  let stream = $state.raw<MediaStream | null>(null);
  let focused = $state(false);
  let error = $state('');
  let input = $state<HTMLTextAreaElement>();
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

  function keydown(event: KeyboardEvent) {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    if (!event.repeat && !busy) send();
  }

  function positionPicker(event: MouseEvent & { currentTarget: HTMLButtonElement }) {
    const box = event.currentTarget.getBoundingClientRect();
    picker.style.left = Math.min(box.left, innerWidth - 190) + 'px';
    picker.style.bottom = innerHeight - box.top + 10 + 'px';
  }
</script>

<VoiceBeam
  theme="auto"
  paused={prefs.paused}
  {stream}
  processing={busy && !recording}
  idle={recording ? 0.18 : focused ? 0.5 : 0.37}
  strength={recording || busy ? 1 : focused ? 0.94 : 0.8}
  scale={1.45}
  style="width:100%"
>
  <form
    aria-label="聊天输入"
    onsubmit={(event) => {
      event.preventDefault();
      if (!recording) send();
    }}
  >
    {#if recording}
      <VoiceNote
        onStream={(next) => (stream = next)}
        onSave={(audio) => (attachment = audio)}
        onActive={(active) => (recording = active)}
      />
    {:else}
      {#if attachment}
        <div class="preview">
          <MediaPreview blob={attachment} small />
          <button
            class="icon-btn"
            type="button"
            aria-label="移除附件"
            onclick={() => (attachment = undefined)}
          >
            <X size={16} />
          </button>
        </div>
      {/if}
      {#if error}<p role="alert">
          {error}<button type="button" aria-label="关闭提示" onclick={() => (error = '')}>
            <X size={14} />
          </button>
        </p>{/if}
      <textarea
        bind:this={input}
        bind:value={draft}
        rows={2}
        aria-label="消息"
        placeholder={live ? '自由提问，试试让模型解释一个现象…' : '输入消息，和我聊聊…'}
        maxlength={live ? 8192 : undefined}
        onkeydown={keydown}
        onfocus={() => (focused = true)}
        onblur={() => (focused = false)}></textarea>
      <div class="tools">
        {#if !live}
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
          <button
            class="round"
            type="button"
            disabled={!!attachment}
            title="添加图片"
            aria-label="添加图片"
            onclick={() => upload?.click()}
          >
            <Plus size={20} />
          </button>
        {/if}
        <button
          class="select"
          type="button"
          aria-label={'选择助手，当前为' + assistants[assistant].name}
          popovertarget="assistant-picker"
          onclick={positionPicker}
        >
          <BotAvatar
            type={assistant}
            color={assistants[assistant].color}
            size={21}
            interactive={false}
            shading="crisp"
            paused={prefs.paused}
            aria-hidden="true"
          />
          {assistants[assistant].name}
          <ChevronDown size={14} />
        </button>
        {#if !live}
          <button
            class="round mic"
            type="button"
            disabled={!!attachment}
            title="录制语音"
            aria-label="录制语音"
            onclick={() => {
              error = '';
              recording = true;
            }}
          >
            <Mic size={19} />
          </button>
        {/if}
        {#if busy}
          <button class="round send" type="button" title="停止回复" aria-label="停止回复" onclick={stop}>
            <Square size={14} fill="currentColor" />
          </button>
        {:else}
          <button
            class="round send"
            type="submit"
            title="发送消息"
            aria-label="发送消息"
            disabled={!draft.trim() && !attachment}
          >
            <ArrowUp size={22} strokeWidth={2.25} />
          </button>
        {/if}
      </div>
    {/if}
  </form>
</VoiceBeam>

<div bind:this={picker} popover="auto" id="assistant-picker">
  {#each assistantTypes as type}
    <button
      type="button"
      aria-pressed={assistant === type}
      onclick={() => {
        assistant = type;
        picker.hidePopover();
        focus();
      }}
    >
      <BotAvatar
        {type}
        color={assistants[type].color}
        size={24}
        interactive={false}
        shading="crisp"
        paused={prefs.paused}
        aria-hidden="true"
      />
      {assistants[type].name}
      {#if assistant === type}<Check size={16} />{/if}
    </button>
  {/each}
</div>

<style>
  form {
    border-radius: 25px;
    background: var(--control);
    padding: 19px 16px 15px;
    box-shadow: inset 0 0 0 1px light-dark(var(--line), #383838);
    transition: box-shadow 0.2s;
  }
  form:focus-within {
    box-shadow: inset 0 0 0 1px var(--subtle);
  }
  textarea,
  .tools,
  .preview,
  p {
    position: relative;
    z-index: 5;
  }
  textarea {
    display: block;
    field-sizing: content;
    min-height: 56px;
    max-height: min(24dvh, 200px);
    width: 100%;
    font-size: 16px;
    line-height: 1.6;
    resize: none;
    border: none;
    outline: none;
    padding: 0 6px;
    background: transparent;
    color: var(--text);
    caret-color: var(--accent);
  }
  textarea::placeholder {
    color: var(--muted);
  }
  .tools,
  .tools button,
  .preview,
  p,
  [popover] button {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .tools {
    margin-top: 8px;
  }
  .tools button {
    background: var(--glass);
    border-radius: 99px;
    height: 38px;
    justify-content: center;
    color: var(--text);
    transition:
      transform 0.16s,
      background 0.16s;
  }
  .tools .round {
    width: 38px;
    flex: none;
  }
  .tools .select {
    font-size: 13px;
    font-weight: 500;
    gap: 7px;
    padding: 0 12px 0 10px;
    white-space: nowrap;
  }
  .select :global(svg) {
    color: var(--muted);
  }
  .tools .mic {
    margin-left: auto;
  }
  .select + .send {
    margin-left: auto;
  }
  .tools button:disabled {
    opacity: 0.5;
  }
  .tools .send {
    background: var(--text);
    color: var(--bg);
  }
  .tools .send:disabled {
    opacity: 0.82;
  }
  .tools button:not(:disabled):hover {
    background: var(--selected);
    transform: translateY(-1px);
  }
  .tools .send:not(:disabled):hover {
    background: var(--accent);
  }
  .tools button:not(:disabled):active {
    transform: scale(0.95);
  }
  .preview,
  p {
    margin: 0 6px 12px;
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
  [popover] :global(svg) {
    margin-left: auto;
  }
  @media (max-width: 580px) {
    form {
      padding: 16px 12px 12px;
      border-radius: 21px;
    }
    .tools {
      gap: 7px;
    }
    .tools .select {
      padding: 0 9px;
      gap: 4px;
    }
  }
</style>
