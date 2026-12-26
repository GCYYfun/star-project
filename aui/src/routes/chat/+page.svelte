<script lang="ts">
  import { onDestroy, tick } from 'svelte';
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
    exampleReply,
    title,
    type Assistant,
    type Turn
  } from './conversation.js';
  import Composer from './Composer.svelte';
  import Assistants from './Assistants.svelte';
  import Exchange from './Exchange.svelte';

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

  const chats = $state([conversation()]);
  let current = $state(0);
  const chat = $derived(chats[current]);
  const last = $derived(chat.turns.at(-1));
  const busy = $derived(!!last && !last.reply);
  const pending = new Map<Turn, number>();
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

  function respond(turn: Turn) {
    // Capture the initiating turn. The visible conversation may change before the reply lands.
    if (turn.reply && turn.reply !== 'stopped') turn.alternate = !turn.alternate;
    turn.reply = undefined;
    pending.set(
      turn,
      window.setTimeout(() => {
        pending.delete(turn);
        const following =
          turn === last && log && log.scrollHeight - log.clientHeight - log.scrollTop < 40;
        turn.reply = exampleReply(turn);
        if (following) scrollToLatest(true);
      }, 1200)
    );
    scrollToLatest();
  }

  function send() {
    if (busy || (!chat.draft.trim() && !chat.attachment)) return;
    chat.turns.push({ text: chat.draft, assistant: chat.assistant, attachment: chat.attachment });
    chat.draft = '';
    chat.attachment = undefined;
    respond(chat.turns[chat.turns.length - 1]);
    composer?.focus();
  }

  function stop() {
    if (!last || !busy) return;
    clearTimeout(pending.get(last));
    pending.delete(last);
    last.reply = 'stopped';
  }

  onDestroy(() => pending.forEach((timer) => clearTimeout(timer)));
</script>

<svelte:head><title>AUI Chat</title></svelte:head>

<div class="chat-page">
  <SiteHeader>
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
      <div class="messages" bind:this={log} role="log" aria-label="聊天记录">
        <div class="column">
          {#each chat.turns as turn (turn)}
            <Exchange {turn} retry={last === turn ? () => respond(turn) : undefined} />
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
          {busy}
          {send}
          {stop}
        />
      {/key}
    </div>
    {#if !last}
      <div class="examples" role="group" aria-label="快捷提问">
        {#each suggestions as { label, icon: Icon, text, bot, color }}
          <button type="button" title={text} onclick={() => prompt(text, bot)}>
            <Icon size={17} {color} strokeWidth={1.9} />
            {label}
          </button>
        {/each}
      </div>
    {/if}
  </main>

  <footer>本地模拟回复，刷新后对话将清空</footer>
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
  .examples {
    margin: 24px auto auto;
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
    .examples {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      margin-top: 20px;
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
    .examples {
      margin-top: 12px;
    }
    .messages {
      padding-top: 10px;
    }
  }
</style>
