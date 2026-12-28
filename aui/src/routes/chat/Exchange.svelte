<script lang="ts">
  import {
    XingLingAvatar,
    CodeResult,
    SourceList,
    type XingLingTone,
    type XingLingMotif,
    thinkingLevels,
    ImageGeneration,
    AgentActivity,
    ToolCall,
    PermissionRequest,
    StreamingMessage,
    type AgentMessage,
    type AgentTask,
    type StreamEffect,
    type PermissionDecision
  } from '#lib';
  import Check from '@lucide/svelte/icons/check';
  import Copy from '@lucide/svelte/icons/copy';
  import RefreshCw from '@lucide/svelte/icons/refresh-cw';
  import { onDestroy } from 'svelte';
  import { usePreferences } from '../preferences.svelte.js';
  import { isPending, currentTask, replyState, type Turn } from './conversation.js';
  import { previewKind } from '#lib/internal/attachment.js';
  import FilePreview from '#lib/internal/FilePreview.svelte';
  import InteractiveRenderer from '#lib/interactive/renderer/InteractiveRenderer.svelte';
  import AnswerStructure from './AnswerStructure.svelte';

  import TaskView from './TaskView.svelte';
  import type { TaskIntent } from './meeting.js';
  let {
    debug = false,
    streamEffect,
    streamSpeed,
    tone,
    motif,
    turn,
    interact,
    current,
    onRetry,
    decide
  }: {
    debug?: boolean;
    streamEffect: StreamEffect;
    streamSpeed: number;
    tone: XingLingTone;
    motif: XingLingMotif;
    turn: Turn;
    interact: (turn: Turn, task: AgentTask, intent: TaskIntent) => void;
    current: boolean;
    onRetry: () => void;
    decide: (turn: Turn, request: AgentMessage, decision: PermissionDecision) => void;
  } = $props();
  const prefs = usePreferences();

  const retry = $derived(current ? onRetry : undefined);
  const answer = $derived(turn.answer);

  // A pair of file cards is as tall as one thumbnail. Only pair adjacent
  // documents so mixed media keeps the order in which it was sent.
  const attachments = $derived.by(() => {
    const items: (File | File[])[] = [];
    for (const file of turn.files) {
      const previous = items.at(-1);
      if (['image', 'audio'].includes(previewKind(file))) items.push(file);
      else if (Array.isArray(previous) && previous.length === 1) previous.push(file);
      else items.push([file]);
    }
    return items;
  });
  const task = $derived(currentTask(answer));
  const call = $derived(answer.parts.find((p) => p.type === 'tool'));
  const tool = $derived(call?.tool);
  const output = $derived(answer.parts.find((p) => p.type === 'text'));
  const copyText = $derived(output?.text);
  const handleDecision = $derived(decide.bind(null, turn, answer));
  const busy = $derived(isPending(answer));
  let copied = $state(false);
  let failed = $state(false);
  let reset: number;

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
      failed = false;
      clearTimeout(reset);
      reset = window.setTimeout(() => (copied = false), 1800);
    } catch {
      failed = true;
    }
  }

  onDestroy(() => clearTimeout(reset));
</script>

<div class="question">
  {#if turn.voice}<small>语音对话</small>{/if}
  {#if turn.files.length}
    <div class="sent-files" role="group" aria-label="消息附件">
      {#each attachments as item (item)}
        {#if Array.isArray(item)}
          <div class="documents">
            {#each item as file (file)}
              <FilePreview {file} files={turn.files} paused={prefs.paused} />
            {/each}
          </div>
        {:else}
          <FilePreview
            file={item}
            files={turn.files}
            paused={prefs.paused}
            single={turn.files.length === 1}
          />
        {/if}
      {/each}
    </div>
  {/if}
  {#if turn.text}<p>{turn.text}</p>{/if}
</div>
<div class="answer" data-answer>
  <XingLingAvatar
    {tone}
    {motif}
    label="个人助手"
    state={current ? replyState(turn) : 'default'}
    size={44}
    paused={prefs.paused || !current || task?.status === 'paused'}
  />
  <div class="body">
    <strong>AUI</strong><span class="level" data-effort={turn.reasoning}>
      {thinkingLevels[turn.reasoning]}思考
    </span>
    {#if turn.visual}
      <!-- Mount the empty runtime while thinking so even a single-frame answer can enter. -->
      <div hidden={!output}>
        <InteractiveRenderer
          runtime={turn.visual}
          textOptions={{ speed: streamSpeed, effect: streamEffect, statusLabel: turn.live?.failure }}
          paused={prefs.paused}
        />
      </div>
    {/if}
    {#each answer.parts as part}
      {#if part.type === 'activity'}
        <AgentActivity phase="thinking" label={part.label} paused={prefs.paused} />
      {:else if part.type === 'permission'}
        {#key part.id}
          <PermissionRequest title={part.title} scope={part.scope} onDecision={handleDecision} />
        {/key}
      {:else if part.type === 'task'}
        {#key part.task.id}
          <TaskView
            task={part.task}
            file={turn.file}
            checking={turn.checking}
            act={interact.bind(null, turn, part.task)}
          />
        {/key}
      {:else if part.type === 'tool'}
        <ToolCall
          name={part.tool.name}
          input={part.tool.input}
          status={part.tool.status}
          output={part.tool.status === 'success' ? part.tool.output : undefined}
          error={part.tool.status === 'error' ? part.tool.error : undefined}
          paused={prefs.paused}
          onRetry={part.tool.status === 'error' ? retry : undefined}
        />
      {:else if part.type === 'text' && !turn.visual}
        {#if tool?.status === 'denied'}<p role="status">{part.text}</p>
        {:else}<StreamingMessage
            speed={streamSpeed}
            effect={streamEffect}
            text={part.text}
            status={part.status}
            paused={prefs.paused}
          />{/if}
      {:else if part.type === 'code'}
        <div class="result"><CodeResult label="Svelte" code={part.code} wrap /></div>
      {:else if part.type === 'image'}
        <ImageGeneration
          images={part.src}
          alt={part.alt}
          theme={prefs.theme}
          paused={prefs.paused}
          revealed
          autoReveal={false}
          borderRadius={16}
          style="display:grid;width:min(100%,360px);margin-top:14px"
        >
          <div class="landscape"></div>
        </ImageGeneration>
      {/if}
    {/each}
    {#if tool?.status === 'success' && call?.links?.length}
      <div class="result">
        <SourceList items={call.links} label="相关文档" limit={2} compact paused={prefs.paused} />
      </div>
    {/if}
    {#if !busy && tool?.status !== 'error' && (copyText || !task || task.status === 'cancelled')}
      <div class="tools">
        {#if copyText && tool?.status !== 'denied'}
          <button
            type="button"
            class="icon-btn"
            title="复制回复"
            aria-label={copied ? '已复制' : '复制回复'}
            onclick={() => copy(turn.visual?.snapshot.text ?? copyText!)}
          >
            {#if copied}<Check size={15} />{:else}<Copy size={15} />{/if}
          </button>
        {/if}
        {#if retry && (!task || task.status === 'cancelled')}
          <button class="icon-btn" title="重新回复" aria-label="重新回复" type="button" onclick={retry}>
            <RefreshCw size={15} />
          </button>
        {/if}
        {#if debug && turn.live && turn.visual}<AnswerStructure
            source={turn.visual.state}
            receipts={turn.live.receipts}
            firstContentMs={turn.live.firstContentMs}
          />{/if}
        {#if failed}<span role="alert">未能复制，请选择文字复制</span>{/if}
      </div>
    {/if}
  </div>
</div>

<style>
  .level[data-effort='standard'] {
    position: absolute;
    clip-path: inset(50%);
    width: 1px;
    height: 1px;
    overflow: hidden;
  }
  .level {
    font-size: 12px;
    color: var(--muted);
    margin-left: 9px;
  }
  .question,
  .answer {
    display: flex;
    align-items: flex-start;
    gap: 16px;
    overflow-wrap: anywhere;
    font-size: 16px;
    line-height: 1.8;
  }
  .question {
    margin-left: auto;
    max-width: min(84%, 580px);
    width: fit-content;
    background: var(--tile);
    border-radius: 21px;
    flex-direction: column;
    padding: 10px 18px;
    margin-bottom: 24px;
  }
  .sent-files {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    max-width: 100%;
    min-width: 0;
  }
  .documents {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    flex: 1 1 212px;
    width: 212px;
    max-width: 100%;
    min-width: 0;
  }
  .question small {
    color: var(--muted);
    font-size: 12px;
    margin-bottom: -10px;
  }
  .answer {
    margin-bottom: 30px;
    scroll-margin-top: 12px;
  }
  .body {
    /* Anchor the visually hidden effort label inside this scrollable reply. */
    position: relative;
    container-type: inline-size;
    min-width: 0;
    flex: 1;
  }
  strong {
    display: inline-block;
    font-size: 14px;
    font-weight: 570;
    line-height: 42px;
  }
  p {
    white-space: pre-wrap;
  }
  .body > :global([data-tool]),
  .body > :global([data-permission]) {
    margin: 6px 0 14px;
  }
  .body > :global([data-phase]),
  [role='status'],
  .tools {
    font-size: 14px;
    color: var(--muted);
  }
  [role='status'],
  .tools {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .tools {
    align-items: flex-start;
    margin: 8px 0 0 -6px;
    gap: 2px;
  }
  .icon-btn {
    width: 30px;
    height: 30px;
    color: var(--muted);
  }
  .result {
    margin-top: 12px;
    min-width: 0;
  }
  .landscape {
    aspect-ratio: 4 / 3;
  }
  @media (max-width: 580px) {
    .question,
    .answer {
      font-size: 15px;
    }
    .body > :global([data-task]),
    .body > :global([data-permission]),
    .body > .result:has(:global([data-code-result])) {
      margin-inline-start: -58px;
    }
    .answer {
      gap: 14px;
    }
  }
</style>
