<script lang="ts">
  import { onDestroy, onMount, tick } from 'svelte';
  import { page } from '$app/state';
  import { replaceState } from '$app/navigation';
  import Terminal from '@lucide/svelte/icons/terminal';
  import ChartSpline from '@lucide/svelte/icons/chart-spline';
  import Images from '@lucide/svelte/icons/images';
  import CalendarClock from '@lucide/svelte/icons/calendar-clock';
  import ShieldCheck from '@lucide/svelte/icons/shield-check';
  import TextCursorInput from '@lucide/svelte/icons/text-cursor-input';
  import BookOpen from '@lucide/svelte/icons/book-open';
  import { createRunner, prompts } from './runner.js';
  import { createLiveRunner } from './live.js';
  import type { PageProps } from './$types';
  import ChartBar from '@lucide/svelte/icons/chart-bar';
  import History from '@lucide/svelte/icons/history';
  import SquarePen from '@lucide/svelte/icons/square-pen';
  import MessageCircle from '@lucide/svelte/icons/message-circle';
  import PenLine from '@lucide/svelte/icons/pen-line';
  import Lightbulb from '@lucide/svelte/icons/lightbulb';
  import Image from '@lucide/svelte/icons/image';
  import CodeXml from '@lucide/svelte/icons/code-xml';
  import SiteHeader from '../SiteHeader.svelte';
  import {
    assistants,
    conversation,
    isPending,
    title,
    type Assistant,
    type Turn
  } from './conversation.js';
  import Composer from './Composer.svelte';
  import Assistants from './Assistants.svelte';
  import Exchange from './Exchange.svelte';

  let { data }: PageProps = $props();
  const model = $derived(data.liveModel);
  const liveSuggestions = [
    {
      label: '为什么会有晚霞？',
      icon: Lightbulb,
      color: 'light-dark(#986007, #f0c476)',
      bot: 'clover',
      text: '用一句话告诉我，为什么傍晚的云会变红？'
    },
    {
      label: '比较三天的客流',
      icon: ChartBar,
      color: 'light-dark(#2866bd, #8bbcff)',
      bot: 'clover',
      text: '一家小店周五、周六、周日分别来了 36、92、68 位客人。哪天最忙？三天差多少？'
    },
    {
      label: '探索波形',
      icon: ChartSpline,
      color: 'light-dark(#7643bc, #bb9aff)',
      bot: 'clover',
      text: '频率和振幅分别怎么影响正弦波？我想自己试几组数。'
    },
    {
      label: '挑一张配图',
      icon: Image,
      color: 'light-dark(#15734b, #75d6a7)',
      bot: 'star',
      text: '我在写一篇夜行手记，比较一下现有的两张风景插画，哪张更适合当封面？'
    },
    {
      label: '选评审时间',
      icon: CalendarClock,
      color: 'light-dark(#9f503f, #f2a795)',
      bot: 'clover',
      text: '想在下周和 Alex 评审设计稿，用示例空档让我先选个时间，看看对应的邀请草稿。'
    }
  ] as const;

  const suggestions = [
    {
      label: '帮我写作',
      icon: PenLine,
      color: 'light-dark(#2866bd, #8bbcff)',
      bot: 'clover',
      text: '帮我写一封轻松的邀请函，约朋友周六去公园野餐。'
    },
    {
      label: '头脑风暴',
      icon: Lightbulb,
      color: 'light-dark(#986007, #f0c476)',
      bot: 'star',
      text: '帮我的生活播客想三个有趣的名字。'
    },
    {
      label: '图片灵感',
      icon: Image,
      color: 'light-dark(#15734b, #75d6a7)',
      bot: 'star',
      text: '给旅行手记挑一张配图，聊聊它的构图。'
    },
    {
      label: '编写代码',
      icon: CodeXml,
      color: 'light-dark(#7643bc, #bb9aff)',
      bot: 'ghost',
      text: '用 Svelte 写一个能切换状态的 AUI 头像组件。'
    }
  ] as const;

  const demos = [
    { id: 'visual', label: '波形图解', icon: ChartSpline },
    { id: 'pictures', label: '比较配图', icon: Images },
    { id: 'schedule', label: '邀请草稿', icon: CalendarClock },
    { id: 'tools', label: '工具调用', icon: Terminal },
    { id: 'permission', label: '权限确认', icon: ShieldCheck },
    { id: 'stream', label: '流式消息', icon: TextCursorInput }
  ] as const;
  const chats = $state([conversation()]);
  let current = $state(0);
  const chat = $derived(chats[current]);
  const last = $derived(chat.turns.at(-1));
  const busy = $derived(!!last && isPending(last.answer));
  let historyPanel: HTMLDivElement;
  let log = $state<HTMLDivElement>();
  let composer = $state<Composer>();

  function select(index: number) {
    historyPanel.hidePopover();
    current = index;
    scrollToLatest();
  }

  async function newChat() {
    const blank = chats.findIndex((c) => !c.turns.length && !c.draft && !c.attachment);
    if (blank >= 0) chats[blank] = conversation();
    select(blank < 0 ? chats.push(conversation()) - 1 : blank);
    await tick();
    composer?.focus();
  }

  function prompt(text: string, assistant: Assistant) {
    chat.assistant = assistant;
    chat.draft = text;
    composer?.focus();
  }

  async function scrollToLatest(showReply = false) {
    await tick();
    if (!log) return;
    // A long answer should start at its first line, even on a phone.
    if (showReply) log.querySelector('[data-answer]:last-child')?.scrollIntoView({ block: 'start' });
    else log.scrollTop = log.scrollHeight;
  }

  function render(turn: Turn, final?: boolean) {
    // Do not drag a reader back to the bottom of an older turn.
    if (turn !== last || !log || log.scrollHeight - log.clientHeight - log.scrollTop > 48) return;
    void scrollToLatest(final);
  }
  const runner = createRunner(render);
  const live = createLiveRunner(render);

  function respond(turn: Turn) {
    if (model) void live.respond(turn, chat.turns);
    else runner.respond(turn);
    void scrollToLatest();
  }

  function send() {
    if (model && (chat.attachment || chat.draft.length > 8192)) return;
    if (busy || (!chat.draft.trim() && !chat.attachment)) return;
    chat.turns.push({
      text: chat.draft,
      assistant: chat.assistant,
      attachment: chat.attachment,
      answer: { phase: 'thinking', text: '' }
    });
    chat.draft = '';
    chat.attachment = undefined;
    respond(chat.turns[chat.turns.length - 1]);
    composer?.focus();
  }

  function runDemo(id: keyof typeof prompts) {
    if (model || busy || chat.draft.trim() || chat.attachment) return;
    chat.draft = prompts[id];
    send();
  }

  function stop() {
    if (last && busy) (last.answer.live ? live : runner).stop(last);
  }

  onMount(() => {
    const selected = demos.find((demo) => demo.id === page.url.searchParams.get('demo'));
    if (selected) {
      replaceState('/chat', page.state);
      runDemo(selected.id);
    }
  });
  onDestroy(runner.destroy);
  onDestroy(live.destroy);
</script>

<svelte:head><title>AUI Chat</title></svelte:head>

<div class="chat-page" data-live={model || undefined}>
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
      .filter(({ c }) => c.turns.length || c.draft.trim() || c.attachment) as { c, index }}
      <button type="button" onclick={() => select(index)} aria-current={current === index}>
        <MessageCircle size={16} />
        <span>{title(c)}</span>
      </button>
    {:else}
      <p>还没有对话</p>
    {/each}
  </div>

  <main class={{ empty: !last }} aria-label="AUI Chat">
    {#if !last}
      <div class="welcome">
        <Assistants bind:selected={chat.assistant} />
        <h1>{assistants[chat.assistant].greeting}</h1>
      </div>
    {:else}
      <div class="messages" bind:this={log} role="log" aria-live="off" aria-label="聊天记录">
        <div class="column">
          {#each chat.turns as turn (turn)}
            <Exchange
              {turn}
              retry={last === turn ? () => respond(turn) : undefined}
              decide={runner.decide}
            />
          {/each}
        </div>
      </div>
    {/if}
    <div class="column compose">
      {#key chat}
        <Composer
          bind:this={composer}
          bind:draft={chat.draft}
          bind:assistant={chat.assistant}
          bind:attachment={chat.attachment}
          live={!!model}
          {busy}
          {send}
          {stop}
        />
      {/key}
    </div>
    {#if !last}
      <div class="shortcuts">
        <div class="examples" role="group" aria-label="快捷提问">
          {#each model ? liveSuggestions : suggestions as { label, icon: Icon, text, bot, color }}
            <button type="button" title={text} onclick={() => prompt(text, bot)}>
              <Icon size={17} {color} strokeWidth={1.9} />
              {label}
            </button>
          {/each}
        </div>
        {#if !model && !chat.draft.trim() && !chat.attachment}
          <div class="demo-links" role="group" aria-label="交互演示">
            {#each demos as { id, label, icon: Icon }}
              <button type="button" onclick={() => runDemo(id)} title={prompts[id]}>
                <Icon size={15} />{label}
              </button>
            {/each}
          </div>
        {/if}
      </div>
    {/if}
  </main>

  <footer>
    {#if model}
      <span class="provider">{model} · SWP</span>
      <span>向模型发送问题、最近 4 轮文字和控件当前值 · 刷新清空</span>
    {:else}本地模拟回复，刷新后对话将清空{/if}
  </footer>
</div>

<style>
  .chat-page {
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
  .shortcuts {
    margin: 24px auto auto;
    display: grid;
    gap: 18px;
  }
  [data-live] .shortcuts {
    max-width: 780px;
  }
  [data-live] footer {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    gap: 4px 14px;
    line-height: 1.6;
  }
  .provider {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--label);
  }
  .provider::before {
    content: '';
    inline-size: 6px;
    block-size: 6px;
    background: light-dark(#16826b, #72cfb7);
    border-radius: 50%;
  }
  .demo-links,
  .demo-links button {
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .demo-links {
    gap: 8px;
    flex-wrap: wrap;
  }
  .demo-links button {
    gap: 6px;
    color: var(--muted);
    font-size: 13px;
    padding: 8px 10px;
    border-radius: 10px;
  }
  .demo-links button:hover {
    color: var(--text);
    background: var(--tile);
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
    flex: 1;
    min-height: 100px;
    overflow: auto;
    padding: 36px 0 12px;
    scrollbar-color: var(--line) transparent;
  }
  footer {
    color: light-dark(var(--muted), #888);
    text-align: center;
    font-size: 12px;
    padding: 15px 8px max(19px, env(safe-area-inset-bottom));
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
    .column {
      width: calc(100% - 32px);
    }
    .shortcuts {
      margin-top: 20px;
      gap: 10px;
    }
    .demo-links {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 0;
    }
    .demo-links button {
      padding: 10px 6px;
      gap: 4px;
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
  @media (max-height: 580px) {
    .welcome :global(.team) {
      display: none;
    }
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
