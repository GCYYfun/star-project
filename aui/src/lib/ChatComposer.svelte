<script module lang="ts">
  import type { AttachmentUploads } from './attachmentUploads.svelte.js';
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
    /** Bind a list to enable local file selection, drop and paste. */
    files?: File[];
    /** When supplied, all retained files must finish uploading before send. */
    uploads?: AttachmentUploads;
    onSend: (text: string, reasoning: ReasoningLevel, files: readonly File[]) => void;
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
  import { fade } from 'svelte/transition';
  import Check from '@lucide/svelte/icons/check';
  import CircleAlert from '@lucide/svelte/icons/circle-alert';
  import ArrowUp from '@lucide/svelte/icons/arrow-up';
  import Paperclip from '@lucide/svelte/icons/paperclip';
  import FileStrip from './internal/FileStrip.svelte';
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
    files = $bindable(),
    uploads,
    onAttach,
    attachment,
    panel,
    stream,
    notice
  }: ChatComposerProps = $props();

  let input = $state<HTMLTextAreaElement>();
  let strip = $state<ReturnType<typeof FileStrip>>();
  let picker = $state<HTMLInputElement>();
  let dragging = $state(false);
  let focused = $state(false);
  let inlineWidth = $state(0);
  let draftWidth = $state(0);
  let meter = $state<HTMLSpanElement>();
  let textHeight = $state(0);
  let previewHeight = $state(0);
  const frozen = $derived(stopped(paused));
  const multiline = $derived(/[\r\n]/.test(value));
  const hasAttachments = $derived(!!files?.length || !!attachment);
  const acceptsFiles = $derived(files !== undefined && !panel);
  const canAttach = $derived(acceptsFiles || !!onAttach);
  const expanded = $derived(
    hasAttachments || multiline || (value.length > 0 && inlineWidth > 0 && draftWidth >= inlineWidth)
  );

  // Settle wrapping during the edit, before resize delivery. Otherwise resizing the
  // textarea inside the meter's observer leaves the enclosing beam a frame behind.
  // The width binding also catches font changes without a new keystroke.
  $effect(() => {
    if (meter && value && !multiline) draftWidth = meter.clientWidth;
  });

  // Older engines need an explicit height. Recalculate on edits and host resizes.
  $effect(() => {
    if (!input || CSS.supports('field-sizing', 'content')) return;
    input.style.height = 'auto';
    if (value && inlineWidth && expanded) input.style.height = input.scrollHeight + 'px';
  });

  const summary = $derived.by(() => {
    if (!uploads || !files?.length) return;
    let done = 0,
      failed = 0,
      cancelled = 0;
    for (const file of files) {
      switch (uploads.get(file)?.status) {
        case 'complete':
          done++;
          break;
        case 'failed':
          failed++;
          break;
        case 'cancelled':
          cancelled++;
          break;
      }
    }
    return { done, failed, cancelled, total: files.length };
  });
  const blocked = $derived(summary && summary.done < summary.total);
  const ready = $derived(!!value.trim() || hasAttachments);
  const sendHint = $derived(
    !blocked
      ? '发送消息'
      : summary?.failed || summary?.cancelled
        ? '请重试或移除未完成的附件'
        : '等待附件上传完成'
  );
  const waiting = $derived(busy && !onStop);
  export async function focus() {
    await tick();
    input?.focus();
  }
  export function chooseFiles() {
    picker?.click();
  }
  function append(incoming: FileList | null) {
    if (!files || !incoming?.length) return;
    files = [...new Set([...files, ...incoming])];
    void focus();
  }
  function removeFile(file: File) {
    files = files?.filter((current) => current !== file);
    void focus();
  }
  function paste(event: ClipboardEvent) {
    const pasted = event.clipboardData?.files;
    if (!acceptsFiles || !pasted?.length) return;
    event.preventDefault();
    append(pasted);
  }
  function drag(event: DragEvent) {
    const data = event.dataTransfer;
    if (!acceptsFiles || !data?.types.includes('Files')) return;
    event.preventDefault();
    data.dropEffect = 'copy';
    dragging = true;
  }
  function leave(event: DragEvent & { currentTarget: HTMLFormElement }) {
    if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
    dragging = false;
  }
  function drop(event: DragEvent) {
    dragging = false;
    const dropped = event.dataTransfer?.files;
    if (!acceptsFiles || !dropped?.length) return;
    event.preventDefault();
    append(dropped);
  }
  function send() {
    if (!busy && !panel && ready && !blocked) onSend(value, reasoning, files?.slice() ?? []);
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
  idle={stream ? 0.18 : focused ? 0.38 : 0.26}
  strength={stream || busy ? 1 : focused ? 0.8 : 0.65}
  scale={1.45}
  style="width:100%"
>
  <form
    aria-label="聊天输入"
    class="aui-interaction"
    data-composer
    data-expanded={!panel && expanded}
    data-paused={frozen}
    onpaste={paste}
    ondragenter={drag}
    ondragover={drag}
    ondragleave={leave}
    ondrop={drop}
    onsubmit={(event) => {
      event.preventDefault();
      send();
    }}
  >
    <div class={['content', { alternate: !!panel }]}>
      {#if panel}
        {@render panel()}
      {:else}
        {#if acceptsFiles}
          <input
            type="file"
            hidden
            multiple
            bind:this={picker}
            onchange={({ currentTarget }) => {
              append(currentTarget.files);
              currentTarget.value = '';
            }}
          />
          {#if dragging}
            <div class="drop-hint" role="status">
              <Paperclip size={18} />松开添加附件
            </div>
          {/if}
        {/if}
        <!-- A submitted recording must leave the draft immediately. Its
             measured space can still collapse without a second player. -->
        <div
          class="attachments"
          style:height={frozen ? undefined : (hasAttachments ? previewHeight : 0) + 'px'}
        >
          {#if hasAttachments}
            <div
              class="preview"
              bind:offsetHeight={previewHeight}
              in:fade={{ duration: frozen ? 0 : 240 }}
              out:fade={{ duration: frozen || busy ? 0 : 240 }}
            >
              {#if files?.length}
                <FileStrip bind:this={strip} {uploads} {files} paused={frozen} remove={removeFile} />
              {/if}
              {@render attachment?.()}
            </div>
          {/if}
        </div>
        {@render notice?.()}
        <div
          class={['entry', { expanded, plain: !canAttach }]}
          style:--text-height={textHeight + 'px'}
          style:--inline-width={inlineWidth + 'px'}
        >
          <!-- Measure against the compact slot even when the editor spans all columns. -->
          <div class="measure" aria-hidden="true" bind:clientWidth={inlineWidth}>
            <span bind:this={meter} bind:clientWidth={draftWidth}>{multiline ? '' : value}</span>
          </div>
          {#if canAttach}
            <button
              class="attach"
              type="button"
              disabled={!!attachment && !acceptsFiles}
              title="添加附件"
              aria-label="添加附件"
              onclick={(event) => (onAttach ? onAttach(event.currentTarget) : chooseFiles())}
            >
              <Plus size={20} />
            </button>
          {/if}
          <div class="editor">
            <textarea
              bind:offsetHeight={textHeight}
              bind:this={input}
              bind:value
              rows={1}
              aria-label="消息"
              {placeholder}
              onkeydown={keydown}
              onfocus={() => (focused = true)}
              onblur={() => (focused = false)}></textarea>
          </div>
          {#if summary}
            <div class="transfers" role="status">
              {#if summary.failed || summary.cancelled}
                <button
                  type="button"
                  title="定位未完成的附件"
                  aria-label="定位未完成的附件"
                  onclick={() => strip?.showIssue()}
                >
                  <CircleAlert size={14} />
                  {summary.failed + summary.cancelled}
                  <span class="cause">
                    {summary.failed && summary.cancelled
                      ? '个待处理'
                      : summary.failed
                        ? '个失败'
                        : '个已取消'}
                  </span>
                </button>
              {:else}
                {#if !blocked}<Check size={14} color="var(--aui-success)" strokeWidth={2.3} />{/if}
                <span class="verb">已上传</span>
                <span>{summary.done}/{summary.total}</span>
              {/if}
            </div>
          {/if}
          <div class="actions">
            <ThinkingLevel bind:value={reasoning} />
            {#if onDictate}
              <button type="button" disabled={busy} title="听写" aria-label="听写" onclick={onDictate}>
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
                disabled={!ready || blocked}
                title={sendHint}
                aria-label="发送消息"
              >
                <ArrowUp size={22} strokeWidth={2.25} />
              </button>
            {/if}
          </div>
        </div>
      {/if}
    </div>
  </form>
</VoiceBeam>

<style>
  form {
    container-type: inline-size;
    margin: 0;
    border-radius: 26px;
    background: var(--aui-panel);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, CanvasText 14%, Canvas);
    color: var(--aui-ink);
  }
  .content {
    position: relative;
    z-index: 5;
    --control-size: 38px;
    padding: 9px;
  }
  .alternate {
    padding: 18px 16px 15px;
  }
  form:focus-within {
    box-shadow: inset 0 0 0 1px color-mix(in srgb, CanvasText 42%, Canvas);
  }
  .drop-hint {
    pointer-events: none;
    position: absolute;
    inset: 4px;
    z-index: 6;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    font-size: 14px;
    font-weight: 500;
    background: color-mix(in srgb, var(--aui-panel) 92%, transparent);
    backdrop-filter: blur(4px);
    border-radius: 22px;
    border: 1px dashed currentColor;
  }
  .attachments {
    display: flex;
    flex-direction: column;
    justify-content: end;
    overflow-clip-margin: 5px;
    overflow: clip;
  }
  .preview {
    display: flow-root;
    flex: none;
  }
  .entry {
    --gap: 5px;
    --inset: calc((var(--control-size) - 24px) / 2);
    --start: calc(var(--control-size) + var(--gap));
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    grid-template-rows: minmax(0, 1fr);
    align-items: end;
    column-gap: var(--gap);
    height: var(--control-size);
  }
  .entry.plain {
    --start: calc(6px + var(--gap));
    grid-template-columns: 6px minmax(0, 1fr) auto;
  }
  .entry.expanded {
    height: calc(var(--control-size) + max(24px, var(--text-height)) + 17px);
  }
  /* The editor measures at the final line width. Only its origin and the
     space above the actions move, so the caret never rewraps mid-transition. */
  .editor {
    grid-area: 1 / 1 / 2 / 3;
    align-self: stretch;
    margin-top: var(--inset);
    min-height: 0;
    overflow: clip;
    min-width: 0;
    pointer-events: none;
  }
  .expanded .editor {
    grid-column-end: -1;
    margin-top: 7px;
  }
  /* A paste can fill the wider editor before the toolbar moves down.
     Reveal the added width only above the controls, keeping line one live. */
  [data-paused='false'] .expanded .editor {
    --line-end: calc(var(--start) + var(--inline-width));
    --above-tools: max(0px, 100% - var(--control-size) - 2px);
    --visible: max(24px, var(--above-tools));
    clip-path: polygon(
      0 0,
      100% 0,
      100% var(--above-tools),
      var(--line-end) var(--above-tools),
      var(--line-end) var(--visible),
      0 var(--visible)
    );
  }
  /* With motion off the intrinsic field height applies in the same layout pass. */
  [data-paused='true'] .entry.expanded {
    height: auto;
  }
  [data-paused='true'] .expanded .editor {
    height: auto;
    margin-bottom: calc(var(--control-size) + 10px);
  }
  .measure,
  textarea {
    min-width: 0;
    font: inherit;
    font-size: 16px;
    letter-spacing: inherit;
    line-height: 24px;
  }
  .measure {
    grid-area: 1 / 2;
    visibility: hidden;
    height: 0;
    overflow: hidden;
    user-select: none;
    pointer-events: none;
  }
  .measure span {
    display: block;
    width: max-content;
    white-space: pre;
  }
  textarea {
    display: block;
    field-sizing: content;
    width: calc(100% - var(--start));
    translate: var(--start) 0;
    pointer-events: auto;
    box-sizing: border-box;
    min-height: 24px;
    max-height: clamp(72px, 28dvh, 216px);
    /* Leave complete lines visible when the draft scrolls. */
    max-height: clamp(3lh, round(down, 28dvh, 1lh), 9lh);
    resize: none;
    outline: none;
    border: none;
    padding: 0;
    margin: 0;
    background: transparent;
    color: inherit;
    caret-color: var(--accent, currentColor);
  }
  textarea:placeholder-shown {
    white-space: pre;
    text-overflow: ellipsis;
    overflow: hidden;
  }
  textarea::placeholder {
    color: color-mix(in srgb, CanvasText 54%, Canvas);
  }
  .expanded textarea {
    width: calc(100% - 20px);
    translate: 10px 0;
  }
  .attach {
    grid-area: 1 / 1;
    z-index: 1;
  }
  .transfers {
    grid-area: 1 / 2;
    height: var(--control-size);
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: 12px;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    color: color-mix(in srgb, var(--aui-ink) 76%, transparent);
    white-space: nowrap;
    overflow: hidden;
  }
  .transfers button {
    color: var(--aui-danger);
    width: auto;
    height: 28px;
    gap: 4px;
    padding: 0 5px;
    font-size: inherit;
    border-radius: 8px;
  }
  .transfers button:focus-visible {
    outline-offset: -2px;
  }
  [data-paused='false'] .transfers {
    animation: show-summary 140ms 100ms both;
  }
  @keyframes show-summary {
    from {
      opacity: 0;
    }
  }
  .actions,
  button {
    display: flex;
    align-items: center;
  }
  .actions {
    grid-area: 1 / 3;
    justify-content: flex-end;
    gap: 4px;
  }
  button {
    background: transparent;
    border-radius: 50%;
    border: 0;
    padding: 0;
    width: var(--control-size);
    height: var(--control-size);
    flex: none;
    justify-content: center;
    color: inherit;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .primary {
    background: var(--aui-ink);
    color: Canvas;
  }
  [data-paused='false'] {
    --shift: 240ms cubic-bezier(0.28, 0.18, 0.22, 1);
  }
  [data-paused='false'] .attachments,
  [data-paused='false'] .entry {
    transition: height var(--shift);
  }
  [data-paused='false'] .editor {
    transition: margin-top var(--shift);
  }
  [data-paused='false'] textarea {
    transition: translate var(--shift);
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
      --control-size: 34px;
      padding: 7px;
    }
    .alternate {
      padding: 16px 12px 12px;
    }
    .actions {
      gap: 2px;
    }
    .entry {
      --gap: 2px;
    }
  }
  @container (max-width: 315px) {
    .transfers {
      font-size: 11px;
      gap: 2px;
    }
    .transfers button {
      padding: 0 1px;
      gap: 2px;
    }
  }
  @container (max-width: 280px) {
    .transfers .verb {
      display: none;
    }
  }
  @container (max-width: 265px) {
    .transfers .cause {
      display: none;
    }
    .transfers button {
      min-width: 28px;
    }
  }
  @container (max-width: 242px) {
    .transfers {
      grid-row: 2;
    }
    .entry,
    .entry.expanded {
      height: auto;
      grid-template-rows: auto auto;
    }
    [data-paused] .entry .editor {
      clip-path: none;
      grid-area: 1 / 1 / 2 / -1;
      height: auto;
      margin: 5px 8px 8px;
    }
    .entry textarea {
      width: 100%;
      translate: none;
    }
    .attach,
    .actions {
      grid-row: 2;
    }
    .actions {
      flex-wrap: wrap;
    }
  }
</style>
