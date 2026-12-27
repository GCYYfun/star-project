<script lang="ts">
  import {
    AnswerView,
    BotAvatar,
    ImageGeneration,
    ThinkingOrb,
    ToolCall,
    PermissionRequest,
    StreamingMessage,
    type PermissionDecision
  } from '#lib';
  import Check from '@lucide/svelte/icons/check';
  import Copy from '@lucide/svelte/icons/copy';
  import RefreshCw from '@lucide/svelte/icons/refresh-cw';
  import { onDestroy } from 'svelte';
  import { usePreferences } from '../preferences.svelte.js';
  import { assistants, isPending, type Answer, type Turn } from './conversation.js';
  import MediaPreview from './MediaPreview.svelte';
  import AnswerStructure from './AnswerStructure.svelte';

  let {
    turn,
    retry,
    decide
  }: {
    turn: Turn;
    retry?: () => void;
    decide: (turn: Turn, request: Answer, decision: PermissionDecision) => void;
  } = $props();
  const prefs = usePreferences();
  const bot = $derived(assistants[turn.assistant]);
  const answer = $derived(turn.answer);
  const call = $derived(answer.call);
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
  {#if turn.attachment}<MediaPreview blob={turn.attachment} />{/if}
  {#if turn.text}<p>{turn.text}</p>{/if}
</div>
<div class="answer" data-answer>
  <BotAvatar
    type={turn.assistant}
    color={bot.color}
    state={busy && answer.phase !== 'waiting' ? 'working' : 'default'}
    size={38}
    shading="plastic"
    paused={prefs.paused || !retry}
    aria-hidden="true"
  />
  <div class="body">
    <strong>{bot.name}</strong>
    {#if answer.phase === 'thinking'}
      <div role="status">
        <ThinkingOrb size={20} paused={prefs.paused} aria-hidden="true" />{answer.live?.receipts === 0
          ? '正在连接…'
          : '正在思考…'}
      </div>
    {/if}
    {#if answer.phase !== 'thinking' || turn.visual}
      {#if answer.phase === 'waiting' && call}
        {#key answer}
          <PermissionRequest
            title="允许读取示例日历吗？"
            scope="仅查看周五下午的空忙时段，用于查找一小时空档。仅本次有效，不会访问设备日历。"
            onDecision={handleDecision}
          />
        {/key}
      {:else if call}
        <ToolCall
          name={call.name}
          input={call.input || '全部组件'}
          status={call.status}
          output={call.output}
          error={call.error}
          paused={prefs.paused}
          onRetry={call.status === 'error' ? retry : undefined}
        >
          {#if call.matches?.length}
            <div class="results">
              {#each call.matches as match}
                <a href={'/docs/' + match.slug} target="_blank" rel="noreferrer">
                  {match.name}<span>{match.label}</span>
                </a>
              {/each}
            </div>
          {/if}
        </ToolCall>
      {/if}
      {#if call?.status === 'denied'}
        <p role="status">{answer.text}</p>
      {:else if turn.visual}
        <div hidden={answer.phase === 'thinking'}>
          <AnswerView
            runtime={turn.visual}
            paused={prefs.paused}
            textOptions={answer.live?.failure ? { statusLabel: answer.live.failure } : undefined}
          />
        </div>
      {:else if answer.phase === 'streaming' || answer.phase === 'completed' || answer.phase === 'cancelled'}
        <StreamingMessage
          text={answer.text}
          paused={prefs.paused}
          status={answer.phase === 'streaming'
            ? 'streaming'
            : answer.phase === 'cancelled'
              ? 'stopped'
              : 'complete'}
        />
        {#if answer.code}<pre><code>{answer.code}</code></pre>{/if}
        {#if answer.image}
          <ImageGeneration
            images={answer.image.src}
            alt={answer.image.alt}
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
      {/if}
      {#if !busy && (answer.phase !== 'failed' || answer.live)}
        <div class="tools">
          {#if answer.text && call?.status !== 'denied'}
            <button
              type="button"
              class="icon-btn"
              title="复制回复"
              aria-label={copied ? '已复制' : '复制回复'}
              onclick={() => copy(turn.visual?.snapshot.text ?? answer.code ?? answer.text)}
            >
              {#if copied}<Check size={15} />{:else}<Copy size={15} />{/if}
            </button>
          {/if}
          {#if retry}
            <button
              class="icon-btn"
              title="重新回复"
              aria-label="重新回复"
              type="button"
              onclick={retry}
            >
              <RefreshCw size={15} />
            </button>
          {/if}
          {#if failed}<span role="alert">未能复制，请选择文字复制</span>{/if}
          {#if answer.live && turn.visual}
            <AnswerStructure runtime={turn.visual} receipts={answer.live.receipts} />
          {/if}
        </div>
      {/if}
    {/if}
  </div>
</div>

<style>
  .question,
  .answer {
    display: flex;
    align-items: flex-start;
    gap: 12px;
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
  .answer {
    margin-bottom: 30px;
    scroll-margin-top: 12px;
  }
  .body {
    min-width: 0;
    flex: 1;
  }
  strong {
    display: block;
    font-size: 14px;
    font-weight: 570;
    line-height: 36px;
  }
  p {
    white-space: pre-wrap;
  }
  .body :global([data-tool]),
  .body :global([data-permission]) {
    margin: 6px 0 14px;
  }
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
    margin: 8px 0 0 -6px;
    gap: 2px;
    align-items: flex-start;
  }
  .icon-btn {
    width: 30px;
    height: 30px;
    color: var(--muted);
  }
  pre {
    background: var(--card);
    border: 1px solid var(--line);
    padding: 16px 18px;
    border-radius: 14px;
    font-size: 14px;
    max-width: 100%;
    overflow: auto;
    margin-top: 12px;
    line-height: 1.65;
  }
  .results {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
    margin-block-start: 10px;
  }
  .results a {
    font-size: 13px;
    padding: 6px 9px;
    border: 1px solid var(--line);
    border-radius: 8px;
  }
  .results a:hover {
    background: var(--hover);
  }
  .results span {
    color: var(--muted);
    margin-left: 6px;
  }
  .landscape {
    aspect-ratio: 4 / 3;
  }
  @media (max-width: 580px) {
    .question,
    .answer {
      font-size: 15px;
    }
    .answer {
      gap: 8px;
    }
    pre {
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      font-size: 13px;
      padding: 12px;
    }
  }
</style>
