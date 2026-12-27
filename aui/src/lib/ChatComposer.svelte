<script module lang="ts">
  import type { Snippet } from 'svelte';
  import type { ReasoningLevel } from './ThinkingLevel.svelte';
  export type ChatComposerProps = {
    value?: string;
    reasoning?: ReasoningLevel;
    placeholder?: string;
    paused?: boolean;
    busy?: boolean;
    /** Without a stop handler the in-flight action can't be interrupted. */
    onStop?: () => void;
    onSend: (text: string, reasoning: ReasoningLevel) => void;
    onDictate?: () => void;
    onVoice?: () => void;
    onAttach?: (trigger: HTMLButtonElement) => void;
    attachment?: Snippet;
    /** Render an alternate input (e.g. voice) without exposing text actions. */
    panel?: Snippet;
    stream?: MediaStream | null;
    notice?: Snippet;
  };
</script>

<script lang="ts">
  import './internal/interaction.css';
  import { tick } from 'svelte';
  import ArrowUp from '@lucide/svelte/icons/arrow-up';
  import Plus from '@lucide/svelte/icons/plus';
  import Mic from '@lucide/svelte/icons/mic';
  import Square from '@lucide/svelte/icons/square';
  import Clock from '@lucide/svelte/icons/clock';
  import AudioLines from '@lucide/svelte/icons/audio-lines';
  import ThinkingLevel from './ThinkingLevel.svelte';
  import VoiceBeam from './VoiceBeam.svelte';
  import { stopped } from './internal/motion.svelte.js';

  let {
    value = $bindable(''),
    reasoning = $bindable<ReasoningLevel>('standard'),
    placeholder = '输入消息…',
    paused,
    busy = false,
    onStop,
    onSend,
    onDictate,
    onVoice,
    onAttach,
    attachment,
    panel,
    stream,
    notice
  }: ChatComposerProps = $props();

  let input = $state<HTMLTextAreaElement>();
  let focused = $state(false);
  const ready = $derived(!!value.trim() || !!attachment);
  const waiting = $derived(busy && !onStop);
  export async function focus() {
    await tick();
    input?.focus();
  }
  function send() {
    if (!busy && !panel && ready) onSend(value, reasoning);
  }
  function keydown(event: KeyboardEvent) {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    if (!event.repeat) send();
  }
</script>

<VoiceBeam
  theme="auto"
  {paused}
  stream={stream ?? null}
  processing={busy && !panel}
  idle={stream ? 0.18 : focused ? 0.5 : 0.37}
  strength={stream || busy ? 1 : focused ? 0.94 : 0.8}
  scale={1.45}
  style="width:100%"
>
  <form
    aria-label="聊天输入"
    class="aui-interaction"
    data-composer
    data-paused={stopped(paused)}
    onsubmit={(event) => {
      event.preventDefault();
      send();
    }}
  >
    <div class="content">
      {#if panel}
        {@render panel()}
      {:else}
        {@render attachment?.()}
        {@render notice?.()}
        <textarea
          bind:this={input}
          bind:value
          rows={2}
          aria-label="消息"
          {placeholder}
          onkeydown={keydown}
          onfocus={() => (focused = true)}
          onblur={() => (focused = false)}></textarea>
        <div class="tools">
          {#if onAttach}
            <button
              type="button"
              disabled={!!attachment}
              title="添加附件"
              aria-label="添加附件"
              onclick={(event) => onAttach?.(event.currentTarget)}
            >
              <Plus size={20} />
            </button>
          {/if}
          <ThinkingLevel bind:value={reasoning} />
          <span class="space"></span>
          {#if onDictate}
            <button
              type="button"
              class="mic"
              disabled={busy}
              title="听写"
              aria-label="听写"
              onclick={onDictate}
            >
              <Mic size={20} strokeWidth={1.8} />
            </button>
          {/if}
          {#if busy}
            <button
              class="primary"
              type="button"
              disabled={waiting}
              title={waiting ? '正在等待回执' : '停止回复'}
              aria-label={waiting ? '正在等待回执' : '停止回复'}
              onclick={onStop}
            >
              {#if waiting}<Clock size={18} />{:else}<Square size={14} fill="currentColor" />{/if}
            </button>
          {:else if !ready && onVoice}
            <button
              class="primary"
              type="button"
              title="语音对话"
              aria-label="语音对话"
              onclick={() => {
                if (!ready && !busy) onVoice?.();
              }}
            >
              <AudioLines size={21} strokeWidth={2.1} />
            </button>
          {:else}
            <button
              class="primary"
              type="submit"
              disabled={!ready}
              title="发送消息"
              aria-label="发送消息"
            >
              <ArrowUp size={22} strokeWidth={2.25} />
            </button>
          {/if}
        </div>
      {/if}
    </div>
  </form>
</VoiceBeam>

<style>
  form {
    container-type: inline-size;
    margin: 0;
    border-radius: 24px;
    background: var(--aui-panel);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, CanvasText 14%, Canvas);
    color: var(--aui-ink);
  }
  .content {
    position: relative;
    z-index: 5;
    padding: 18px 16px 15px;
  }
  form:focus-within {
    box-shadow: inset 0 0 0 1px color-mix(in srgb, CanvasText 42%, Canvas);
  }
  textarea {
    display: block;
    field-sizing: content;
    min-height: 56px;
    max-height: min(24dvh, 200px);
    width: 100%;
    box-sizing: border-box;
    font: inherit;
    font-size: 16px;
    line-height: 1.6;
    resize: none;
    outline: none;
    border: none;
    padding: 0 6px;
    background: transparent;
    color: inherit;
    caret-color: var(--accent, currentColor);
  }
  textarea::placeholder {
    color: color-mix(in srgb, CanvasText 60%, Canvas);
  }
  .tools,
  button {
    display: flex;
    align-items: center;
  }
  .tools {
    margin-top: 8px;
    gap: 6px;
  }
  .space {
    flex: 1;
  }
  button {
    background: color-mix(in srgb, currentColor 7%, transparent);
    border-radius: 50%;
    border: 0;
    padding: 0;
    width: 38px;
    height: 38px;
    flex: none;
    justify-content: center;
    color: inherit;
    cursor: pointer;
  }
  .mic {
    background: transparent;
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .primary {
    background: var(--aui-ink);
    color: Canvas;
  }
  [data-paused='false'] button {
    transition:
      transform 160ms,
      background-color 160ms;
  }
  [data-paused='false'] .primary :global(svg) {
    animation: appear 180ms cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  @keyframes appear {
    from {
      transform: scale(0.8);
      opacity: 0.2;
    }
  }
  button:focus-visible {
    outline: 2px solid var(--aui-ink);
    outline-offset: 3px;
  }
  button:not(:disabled):hover {
    background: color-mix(in srgb, CanvasText 12%, Canvas);
  }
  .primary:not(:disabled):hover {
    background: var(--aui-active);
  }
  [data-paused='false'] button:not(:disabled):active {
    transform: scale(0.95);
  }
  @container (max-width: 370px) {
    .content {
      padding: 16px 12px 12px;
    }
    .tools {
      gap: 3px;
    }
    button {
      width: 34px;
      height: 34px;
    }
  }
  @container (max-width: 242px) {
    .content {
      padding-inline: 7px;
    }
    .tools {
      flex-wrap: wrap;
    }
  }
</style>
