<script lang="ts">
  import { onDestroy, onMount, tick } from 'svelte';
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import ChartSpline from '@lucide/svelte/icons/chart-spline';
  import Rotate3d from '@lucide/svelte/icons/rotate-3d';
  import Timer from '@lucide/svelte/icons/timer';
  import Ruler from '@lucide/svelte/icons/ruler';
  import ChartBar from '@lucide/svelte/icons/chart-bar';
  import Box from '@lucide/svelte/icons/box';
  import Images from '@lucide/svelte/icons/images';
  import CalendarClock from '@lucide/svelte/icons/calendar-clock';
  import CalendarDays from '@lucide/svelte/icons/calendar-days';
  import Search from '@lucide/svelte/icons/search';
  import FileDiff from '@lucide/svelte/icons/file-diff';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import ShieldCheck from '@lucide/svelte/icons/shield-check';
  import TextCursorInput from '@lucide/svelte/icons/text-cursor-input';
  import BookOpen from '@lucide/svelte/icons/book-open';
  import { previewExample, simulatedUploader, uploadExample } from './uploads.js';
  import { createRunner } from './runner.js';
  import { scenes, sceneIds, taskScenes, interactiveScenes, type SceneId } from './scenes.js';
  import Waves from '@lucide/svelte/icons/waves';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import {
    ChatComposer,
    createAttachmentUploads,
    streamEffects,
    streamSpeeds,
    type ReasoningLevel,
    type XingLingTone,
    type XingLingMotif,
    type StreamEffect
  } from '#lib';
  import History from '@lucide/svelte/icons/history';
  import SquarePen from '@lucide/svelte/icons/square-pen';
  import MessageCircle from '@lucide/svelte/icons/message-circle';
  import PenLine from '@lucide/svelte/icons/pen-line';
  import Lightbulb from '@lucide/svelte/icons/lightbulb';
  import Image from '@lucide/svelte/icons/image';
  import CodeXml from '@lucide/svelte/icons/code-xml';
  import SiteHeader from '../SiteHeader.svelte';
  import {
    exampleReply,
    conversation,
    newAnswer,
    currentTask,
    isPending,
    title,
    type CaptureMode,
    type Turn
  } from './conversation.js';
  import Composer from './Composer.svelte';
  import ChatSky from './ChatSky.svelte';
  import Assistants from './Assistants.svelte';
  import Exchange from './Exchange.svelte';

  import { createLiveRunner } from './live.js';
  import type { PageProps } from './$types';
  import { usePreferences } from '../preferences.svelte.js';
  import { liveSuggestions } from './livePrompts.js';

  const prefs = usePreferences();
  let { data }: PageProps = $props();
  const model = $derived(data.liveModel);
  const suggestions = [
    {
      label: '帮我写作',
      icon: PenLine,
      color: 'light-dark(#2866bd, #8bbcff)',
      text: '帮我写一封轻松的邀请函，约朋友周六去公园野餐。'
    },
    {
      label: '头脑风暴',
      icon: Lightbulb,
      color: 'light-dark(#986007, #f0c476)',
      text: '帮我的生活播客想三个有趣的名字。'
    },
    {
      label: '图片灵感',
      icon: Image,
      color: 'light-dark(#15734b, #75d6a7)',
      text: '给旅行手记挑一张配图，聊聊它的构图。'
    },
    {
      label: '编写代码',
      icon: CodeXml,
      color: 'light-dark(#7643bc, #bb9aff)',
      text: '用 Svelte 写一个能切换状态的 AUI 头像组件。'
    }
  ] as const;

  const effects: Record<StreamEffect, string> = {
    typewriter: '打字机',
    fade: '淡入',
    scale: '缩放',
    rise: '上浮',
    wave: '波浪'
  };
  let streamEffect = $state<StreamEffect>('fade');

  let streamSpeed = $state(1);
  let tone = $state<XingLingTone>('mint');
  let motif = $state<XingLingMotif>('halo');
  let capture = $state<CaptureMode>('text');
  const icons = {
    meeting: CalendarDays,
    tools: Search,
    review: FileDiff,
    permission: ShieldCheck,
    stream: TextCursorInput,
    visual: ChartSpline,
    minutes: Timer,
    area: Ruler,
    bars: ChartBar,
    prism: Rotate3d,
    geometry: Box,
    pictures: Images,
    schedule: CalendarClock
  };
  const shortcuts: SceneId[] = ['meeting', 'tools', 'review'];
  const secondary = taskScenes.filter((id) => !shortcuts.includes(id));
  let more = $state<HTMLDivElement>();
  let moreButton = $state<HTMLButtonElement>();
  function alignMore() {
    if (!more?.matches(':popover-open') || !moreButton) return;
    const rect = moreButton.getBoundingClientRect();
    more.style.left =
      Math.max(8, Math.min(rect.right - more.offsetWidth, innerWidth - more.offsetWidth - 8)) + 'px';
    const above = rect.top - more.offsetHeight - 9;
    more.style.top =
      Math.max(8, Math.min(above > 8 ? above : rect.bottom + 9, innerHeight - more.offsetHeight - 8)) +
      'px';
    more.style.visibility = '';
  }
  const chats = $state([conversation()]);
  // Drafts keep transferring when the visible composer switches conversations.
  const uploads = createAttachmentUploads(() => chats.flatMap((c) => c.files), simulatedUploader());
  let current = $state(0);
  const chat = $derived(chats[current]);
  const last = $derived(chat.turns.at(-1));
  const hasDraft = $derived(!!chat.draft.trim() || chat.files.length > 0);
  const busy = $derived(!!last && isPending(last.answer));
  const submitted = $derived(last && currentTask(last.answer)?.status === 'submitted');
  let historyPanel: HTMLDivElement;
  let log = $state<HTMLDivElement>();
  let logHeight = $state(0);
  let composer = $state<Pick<Composer, 'focus'>>();

  function select(index: number) {
    historyPanel.hidePopover();
    capture = 'text';
    current = index;
    scrollToLatest();
  }

  async function newChat() {
    const blank = chats.findIndex((c) => !c.turns.length && !c.draft && !c.files.length);
    if (blank >= 0) chats[blank] = conversation();
    select(blank < 0 ? chats.push(conversation()) - 1 : blank);
    await tick();
    composer?.focus();
  }

  function prompt(text: string) {
    more?.hidePopover();
    if (hasDraft || capture !== 'text') return;
    chat.draft = text;
    composer?.focus();
  }

  async function scrollToLatest(showReply = false) {
    await tick();
    if (!log) return;
    // A drawing can grow while a pointer is down. Keep its anchor stable
    // across later layers, streamed explanations and the final receipt.
    const scene = log.querySelector(
      '[data-answer]:last-child :is([data-program], [data-block=building])'
    );
    if (scene) {
      if (scene.matches(':focus-within')) return;
      const answer = scene.closest('[data-answer]')!;
      const top = log.getBoundingClientRect().top;
      const anchor = Math.min(
        answer.getBoundingClientRect().top - 12,
        scene.getBoundingClientRect().top - 8
      );
      log.scrollTop += Math.max(0, anchor - top);
      return;
    }
    // A long answer should start at its first line, even on a phone.
    if (showReply) log.querySelector('[data-answer]:last-child')?.scrollIntoView({ block: 'start' });
    else {
      log.scrollTop = log.scrollHeight;
      // Keep the action under review visible above its confirmation controls on short screens.
      const preview = log.querySelector('[data-answer]:last-child [data-action]');
      if (preview && preview.getBoundingClientRect().top < log.getBoundingClientRect().top + 6)
        preview.scrollIntoView({ block: 'start' });
    }
  }

  function render(turn: Turn, final?: boolean) {
    // Do not drag a reader back to the bottom of an older turn.
    if (turn !== last || !log || log.scrollHeight - log.clientHeight - log.scrollTop > 48) return;
    void scrollToLatest(final);
  }
  const runner = createRunner(render, () => streamSpeed);
  const live = createLiveRunner(render);
  function respond(turn: Turn, retry = false) {
    if (model) void live.respond(turn, chat.turns);
    else runner.respond(turn, retry);
    void scrollToLatest();
  }

  function onVoiceTurn(spoken: string) {
    const turn: Turn = {
      text: spoken,
      files: [],
      voice: true,
      reasoning: chat.reasoning,
      answer: newAnswer(chat.id, chat.reasoning)
    };
    const reply = exampleReply(turn).text;
    turn.answer.parts = [{ type: 'text', text: reply, status: 'complete' }];
    chat.turns.push(turn);
    void scrollToLatest();
    return reply;
  }

  function send(
    text: string,
    reasoning: ReasoningLevel,
    files: readonly File[],
    { focus = true, delayedDelivery = false } = {}
  ) {
    if (busy || capture !== 'text' || (!text.trim() && !files.length)) return;
    if (model && (files.length || text.length > 8192)) return;
    chat.turns.push({
      text,
      delayedDelivery,
      reasoning,
      files,
      answer: newAnswer(chat.id, reasoning)
    });
    chat.draft = '';
    chat.files = [];
    respond(chat.turns[chat.turns.length - 1]);
    if (focus) composer?.focus();
  }

  function runDemo(id: SceneId, delayedDelivery = false) {
    more?.hidePopover();
    if (model || busy || capture !== 'text' || hasDraft) return;
    send(scenes[id].prompt, chat.reasoning, [], { focus: false, delayedDelivery });
  }

  function stop() {
    if (last && busy) (last.live ? live : runner).stop(last);
  }

  onMount(() => {
    streamEffect = streamEffects.find((mode) => mode === page.url.searchParams.get('effect')) ?? 'fade';
    streamSpeed = streamSpeeds.find((rate) => String(rate) === page.url.searchParams.get('speed')) ?? 1;
    const demo = page.url.searchParams.get('demo');
    const selected = sceneIds.find((id) => id === demo);
    if (demo === 'preview') {
      void goto('/chat', { shallow: true, replace: true, state: page.state });
      const request = new AbortController();
      const owner = chat;
      const empty = owner.files;
      void previewExample(request.signal).then((files) => {
        if (!request.signal.aborted && chat === owner && owner.files === empty && !hasDraft && !last)
          owner.files = files;
      });
      return () => request.abort();
    } else if (demo === 'upload') {
      void goto('/chat', { shallow: true, replace: true, state: page.state });
      chat.files = uploadExample();
    } else if (demo === 'voice') {
      // Opening the panel never starts capture or the simulated conversation.
      void goto('/chat', { shallow: true, replace: true, state: page.state });
      capture = 'voice';
    } else if (selected) {
      const delayed = selected === 'meeting' && page.url.searchParams.get('delivery') === 'delayed';
      void goto('/chat', { shallow: true, replace: true, state: page.state });
      runDemo(selected, delayed);
    }
  });
  onDestroy(runner.destroy);
  onDestroy(live.destroy);
</script>

{#snippet action(id: SceneId, Icon: typeof CalendarDays)}
  <button type="button" data-demo={id} onclick={() => runDemo(id)} title={scenes[id].prompt}>
    <Icon size={16} />{scenes[id].shortcut}
  </button>
{/snippet}

<svelte:window onresize={alignMore} />
<svelte:head><title>AUI Chat</title></svelte:head>

<div
  class="chat-page"
  data-live={model || undefined}
  data-live-provider={model ? data.liveProvider : undefined}
  data-text-first={model && data.textFirst ? 'true' : undefined}
>
  {#if !last && capture !== 'voice'}<ChatSky {tone} />{/if}
  <SiteHeader>
    <a href="/docs" class="icon-btn docs-link" aria-label="开发文档" title="开发文档">
      <BookOpen size={18} />
    </a>
    <button
      type="button"
      class="icon-btn"
      aria-label="历史对话"
      title="历史对话"
      popovertarget="history"
    >
      <History size={19} />
    </button>
    <button type="button" class="small-btn new" aria-label="新对话" title="新对话" onclick={newChat}>
      <SquarePen size={16} /><span>新对话</span>
    </button>
  </SiteHeader>

  <div popover="auto" id="history" bind:this={historyPanel}>
    <h2>历史对话</h2>
    {#each chats
      .map((c, index) => ({ c, index }))
      .reverse()
      .filter(({ c }) => c.turns.length || c.draft.trim() || c.files.length) as { c, index }}
      <button type="button" onclick={() => select(index)} aria-current={current === index}>
        <MessageCircle size={16} />
        <span>{title(c)}</span>
      </button>
    {:else}
      <p>还没有对话</p>
    {/each}
  </div>

  <main
    class={{ empty: !last && capture !== 'voice', voice: capture === 'voice' }}
    aria-label="AUI Chat"
  >
    {#if !last}
      {#if capture !== 'voice'}
        <div class="welcome">
          <div class="portrait"><Assistants bind:tone bind:motif /></div>
          <h1>今天想聊点什么？</h1>
        </div>
      {/if}
    {:else}
      <div
        class="messages"
        bind:this={log}
        bind:clientHeight={logHeight}
        style:--log-height={logHeight + 'px'}
        role="log"
        aria-live="off"
        aria-label="聊天记录"
      >
        <div class="column">
          {#each chat.turns as turn (turn)}
            <Exchange
              {streamEffect}
              {streamSpeed}
              {tone}
              {motif}
              {turn}
              current={last === turn && !turn.voice && capture === 'text'}
              onRetry={() => respond(turn, true)}
              decide={runner.decide}
              interact={runner.interact}
            />
          {/each}
        </div>
      </div>
    {/if}
    <div
      class={['column compose', { standalone: !last && capture !== 'text' }]}
      inert={!!model && !composer}
    >
      {#key chat}
        {#if model}
          <!-- Bind only capabilities allowed by the live text contract. -->
          <ChatComposer
            bind:this={composer}
            bind:value={chat.draft}
            bind:reasoning={chat.reasoning}
            paused={prefs.paused}
            {busy}
            onSend={send}
            onStop={stop}
          >
            {#snippet notice()}
              {#if chat.draft.length > 8192}<p role="alert">请将问题缩短到 8192 字以内</p>{/if}
            {/snippet}
          </ChatComposer>
        {:else}
          <Composer
            bind:this={composer}
            bind:draft={chat.draft}
            bind:reasoning={chat.reasoning}
            bind:capture
            {tone}
            {motif}
            {onVoiceTurn}
            bind:files={chat.files}
            {uploads}
            {busy}
            {submitted}
            {send}
            {stop}
          />
        {/if}
      {/key}
    </div>
    {#if model && !last}
      <div class="shortcuts" inert={hasDraft}>
        <div class="examples" role="group" aria-label="快捷提问">
          {#each liveSuggestions as { label, icon: Icon, text, color }}
            <button type="button" title={text} onclick={() => prompt(text)}>
              <Icon size={16} {color} />{label}
            </button>
          {/each}
        </div>
      </div>
    {:else if !last && capture === 'text'}
      <div class="shortcuts" inert={hasDraft}>
        <div class="examples" role="group" aria-label="快捷提问">
          {#each shortcuts as id}
            {@render action(id, icons[id])}
          {/each}
          <button
            type="button"
            bind:this={moreButton}
            popovertarget="more-prompts"
            aria-label="更多提问"
          >
            <Ellipsis size={16} />更多
          </button>
        </div>
        <div
          id="more-prompts"
          bind:this={more}
          popover="auto"
          onbeforetoggle={(event) => {
            if (event.newState === 'open') event.currentTarget.style.visibility = 'hidden';
          }}
          ontoggle={alignMore}
        >
          {#each secondary as id}
            {@render action(id, icons[id])}
          {/each}
          <p>交互回答</p>
          {#each interactiveScenes as id}
            {@render action(id, icons[id])}
          {/each}
          <p>填入草稿</p>
          {#each suggestions as { label, icon: Icon, text, color }}
            <button type="button" title={text} onclick={() => prompt(text)}>
              <Icon size={16} {color} strokeWidth={1.9} />
              {label}
            </button>
          {/each}
        </div>
      </div>
    {/if}
  </main>

  <footer>
    {#if model}
      <span>{model} · {data.liveProvider} · SWP</span>
      {#if data.textFirst}<span title="先用同一模型生成简短正文，按需用所选思考程度续写">
          文字先行 · 每轮最多两次推理
        </span>{/if}
      <span>发送问题、最近 4 轮文字和控件当前值 · 刷新清空</span>
    {:else}
      <span>{chat.files.length ? '本地模拟上传，文件不离开浏览器' : '本地模拟回复，刷新即清空'}</span>
    {/if}
    <label title="流式消息动效">
      <Waves size={14} aria-hidden="true" />
      {effects[streamEffect]}
      <ChevronDown size={13} aria-hidden="true" />
      <select aria-label="文字动效" bind:value={streamEffect}>
        {#each streamEffects as key}
          <option value={key}>{effects[key]}</option>
        {/each}
      </select>
    </label>
    <label title="文字速度">
      {streamSpeed}× <ChevronDown size={13} aria-hidden="true" />
      <select aria-label="文字速度" bind:value={streamSpeed}>
        {#each streamSpeeds as speed}<option value={speed}>{speed}×</option>{/each}
      </select>
    </label>
  </footer>
</div>

<style>
  .chat-page {
    position: relative;
    isolation: isolate;
    height: 100dvh;
    display: flex;
    flex-direction: column;
  }
  .new {
    margin-left: 8px;
  }
  main {
    display: flex;
    flex-direction: column;
    min-height: 0;
    flex: 1;
    overflow: auto;
    padding-block: 8px 0;
  }
  main.empty {
    padding-block: 24px 60px;
  }
  .column {
    width: min(720px, calc(100% - 48px));
    margin-inline: auto;
  }
  .welcome {
    display: flex;
    align-items: center;
    flex-direction: column;
    margin-top: auto;
  }
  h1 {
    margin: 20px 0 32px;
    font-size: 34px;
    font-weight: 560;
    letter-spacing: -0.7px;
  }
  .compose {
    flex: none;
    border-radius: 25px;
    box-shadow: 0 10px 36px light-dark(#00000009, #0002);
  }
  .standalone {
    margin-block: auto;
  }
  /* Keep the live portrait in place as the first transcript arrives. */
  .voice .compose {
    order: -1;
    margin-block: clamp(0px, 14dvh - 72px, 75px) 0;
  }
  .welcome + .standalone {
    margin-top: 0;
  }
  .shortcuts {
    margin: 24px auto auto;
    display: grid;
    gap: 18px;
  }
  /* Keep the input and the main action stationary on the first keystroke. */
  .shortcuts[inert] {
    visibility: hidden;
  }
  #more-prompts {
    position: fixed;
    inset: auto;
    margin: 0;
    padding: 6px;
    width: min(282px, calc(100vw - 16px));
    max-height: calc(100dvh - 16px);
    overflow: auto;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 16px;
    box-shadow: var(--shadow);
  }
  #more-prompts:popover-open {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  #more-prompts p {
    grid-column: 1/-1;
    padding: 12px 10px 4px;
    font-size: 12px;
    color: var(--muted);
    border-top: 1px solid var(--line);
    margin: 5px 2px 0;
  }
  #more-prompts button {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 14px;
    padding: 10px 12px;
    border-radius: 10px;
    width: 100%;
  }
  #more-prompts button:hover {
    background: var(--hover);
  }
  .examples {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    justify-content: center;
    padding-inline: 14px;
  }
  .examples button {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    border-radius: 99px;
    background: var(--card);
    border: 1px solid var(--line);
    color: var(--label);
    padding: 0 16px;
    height: 39px;
    font-size: 14px;
  }
  .examples button:hover,
  #history button:hover {
    background: var(--hover);
    color: var(--text);
  }
  .messages {
    /* Reserve the same drawing area while the first scene is being prepared. */
    --aui-interactive-stage-width: clamp(260px, calc(var(--log-height) * 0.56), 536px);
    flex: 1;
    min-height: 100px;
    overflow: auto;
    padding: 36px 0 12px;
    scrollbar-color: var(--line) transparent;
  }
  /* Reserve the visible reply area before the worker commits its first
     layer, including on follow-ups at the end of a long conversation. */
  .messages :global([data-answer]:last-child:has([data-program], [data-block='building'])) {
    min-height: calc(var(--log-height) - 54px);
  }
  footer {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    flex-wrap: wrap;
    color: light-dark(var(--muted), #888);
    text-align: center;
    font-size: 12px;
    padding: 9px 8px max(13px, env(safe-area-inset-bottom));
  }
  footer label {
    display: inline-flex;
    gap: 5px;
    align-items: center;
    position: relative;
    padding: 5px 7px;
    border-radius: 8px;
    color: var(--label);
  }
  footer label:hover {
    background: var(--hover);
    color: var(--text);
  }
  footer label:focus-within {
    outline: 2px solid var(--text);
  }
  footer select {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    opacity: 0;
    cursor: pointer;
  }
  @media (max-width: 400px) {
    footer {
      gap: 3px;
      font-size: 11px;
    }
    footer label {
      gap: 3px;
    }
  }
  @media (prefers-contrast: more) {
    footer {
      color: var(--label);
    }
  }
  #history {
    position: fixed;
    inset: 62px 112px auto auto;
    margin: 0;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 16px;
    padding: 8px;
    box-shadow: var(--shadow);
    width: min(300px, calc(100% - 32px));
    max-height: min(60dvh, 480px);
  }
  #history h2 {
    font-size: 14px;
    padding: 8px 10px;
  }
  #history p {
    font-size: 14px;
    padding: 18px 10px;
    color: var(--muted);
  }
  #history button {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 14px;
    border-radius: 10px;
    text-align: left;
    padding: 10px;
  }
  #history button[aria-current='true'] {
    background: var(--glass);
  }
  #history :global(svg) {
    flex: none;
    color: var(--muted);
  }
  #history span {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  @media (max-width: 580px) {
    footer {
      gap: 3px;
      font-size: 11px;
    }
    .column {
      width: calc(100% - 32px);
    }
    .shortcuts {
      margin-top: 20px;
      gap: 10px;
    }
    .examples {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
    }
    .examples button {
      height: 38px;
      font-size: 13px;
    }
    h1 {
      font-size: 27px;
      margin: 14px 0 24px;
    }
    .new {
      margin: 0;
      border: none;
      background: none;
      padding: 0;
      width: 36px;
    }
    .new span {
      display: none;
    }
    #history {
      inset: 54px 16px auto auto;
    }
    main.empty {
      padding-bottom: 38px;
    }
  }
  /* Reserve the same space through the first keystroke, then give it back
     continuously as the editor expands. Keep both centering margins in flow. */
  @media (max-height: 760px) {
    main.empty:has(.compose :global([data-paused='false'])) {
      --shift: 240ms cubic-bezier(0.28, 0.18, 0.22, 1);
      transition: padding-block var(--shift);
    }
    .welcome h1 {
      height: 1lh;
      overflow: clip;
      transition:
        height var(--shift),
        margin-block var(--shift),
        opacity var(--shift);
    }
    .shortcuts {
      grid-template-rows: 1fr;
      transition:
        grid-template-rows var(--shift),
        margin-top var(--shift),
        opacity var(--shift);
    }
    .examples {
      min-height: 0;
      overflow: clip;
      overflow-clip-margin: 6px;
    }
    main.empty:has(.compose :global([data-expanded='true'])) {
      padding-block: 0 8px;
      & h1 {
        height: 0;
        opacity: 0;
        margin-block: 0 12px;
      }
      & .shortcuts {
        grid-template-rows: 0fr;
        margin-top: 0;
        opacity: 0;
      }
    }
  }
  @media (max-height: 480px) {
    .welcome {
      display: grid;
      justify-items: center;
      grid-template-rows: 1fr auto;
      transition:
        grid-template-rows var(--shift),
        opacity var(--shift),
        visibility var(--shift);
    }
    .portrait {
      min-height: 0;
      overflow: clip;
    }
    .welcome:has(+ .compose :global([data-expanded='true'])) {
      grid-template-rows: 0fr auto;
      opacity: 0;
      visibility: hidden;
    }
    .welcome:has(+ .compose :global([data-expanded='true'])) h1 {
      margin-bottom: 0;
    }
  }
  @media (max-height: 580px) {
    main.empty {
      padding-block: 0 10px;
    }
    h1 {
      font-size: 23px;
      margin-block: 8px 16px;
    }
    footer {
      padding-block: 6px;
    }
    .shortcuts {
      margin-top: 12px;
      gap: 6px;
    }
    .messages {
      padding-top: 10px;
    }
  }
</style>
