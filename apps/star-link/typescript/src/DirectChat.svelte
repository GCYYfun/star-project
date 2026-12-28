<script lang="ts">
  import { tick, untrack } from 'svelte';
  import type { Direct, Decision } from './direct.svelte';

  let { inbox, close, world = true }: { inbox: Direct; close?: () => void; world?: boolean } = $props();
  const contact = $derived(inbox.current);
  const game = $derived(!!close);
  const last = $derived(inbox.messages.at(-1));
  const canSend = $derived(contact?.actions.includes('send'));
  const linked = $derived(contact?.state === 'linked');
  const clock = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
  let drafts = $state<Record<string, string>>({});
  let scrolling = $state<HTMLDivElement>();
  let input = $state<HTMLTextAreaElement>();
  let atEnd = $state(true);
  let visible = $state<DocumentVisibilityState>('visible');
  let details = $state(false);
  let confirming = $state<Decision>();
  let previous = '';

  async function end() {
    await tick();
    if (scrolling) scrolling.scrollTop = scrolling.scrollHeight;
  }

  $effect(() => {
    const id = inbox.selected;
    const tail = last;
    if (id !== previous) {
      previous = id;
      atEnd = true;
      details = false;
      confirming = undefined;
    }
    if (tail && untrack(() => atEnd || tail.author_id === 'self')) void end();
  });
  $effect(() => {
    const unread = contact?.unread;
    const position = last?.position;
    const current = contact;
    if (current && unread && position && visible === 'visible' && atEnd) {
      void inbox.markRead(current, position);
    }
  });

  async function earlier() {
    if (!scrolling) return;
    const old = scrolling.scrollHeight,
      top = scrolling.scrollTop;
    await inbox.earlier();
    await tick();
    if (scrolling) scrolling.scrollTop = top + scrolling.scrollHeight - old;
  }
  async function send() {
    const id = inbox.selected;
    const draft = drafts[id];
    if (!draft?.trim()) return;
    if (await inbox.send(draft.trim())) {
      if (drafts[id] === draft) drafts[id] = '';
      if (inbox.selected === id) input?.focus();
    }
  }
  async function decide(decision: Decision) {
    await inbox.change(decision);
    confirming = undefined;
    details = false;
  }
</script>

<svelte:document bind:visibilityState={visible} />
{#if contact}
  <section class="private" class:game aria-label={contact.name + '私聊'} data-thread={contact.thread_id}>
    <div class="bar">
      <div class="person">
        <span class="portrait" aria-hidden="true">{Array.from(contact.name)[0]}</span>
        <div>
          <h2>{contact.name}</h2>
          <p class="status">
            <i class:online={contact.online}></i>
            {contact.state === 'blocked'
              ? '已屏蔽'
              : contact.state === 'removed'
                ? '已移除'
                : contact.online
                  ? '在线'
                  : '离线'}
            · {contact.agent ? '第三方 AC' : '玩家'} · 私聊
          </p>
        </div>
      </div>
      {#if linked || contact.state === 'blocked' || contact.state === 'removed'}
        <button
          class="manage"
          aria-expanded={details}
          onclick={() => {
            details = !details;
            confirming = undefined;
          }}
        >
          联系设置
        </button>
      {/if}
      {#if close}
        <button class="back" aria-label="返回岛上" onclick={close}>
          <svg
            viewBox="0 0 24 24"
            width="20"
            height="20"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            aria-hidden="true"
          >
            <path d="M6 6L18 18M6 18L18 6" />
          </svg>
        </button>
      {:else if world}
        <a class="back" href="/game/" data-sveltekit-reload>返回星港</a>
      {/if}
    </div>
    {#if details}
      <div class="options">
        {#if confirming}
          <p>
            {confirming === 'block'
              ? '屏蔽后不再互相接收发言和邀请。'
              : '移除后将停止新消息和主动联系。'}你的记录会保留。
          </p>
          <button onclick={() => (confirming = undefined)}>取消</button>
          <button class="danger" disabled={inbox.busy} onclick={() => confirming && decide(confirming)}>
            {confirming === 'block' ? '确认屏蔽' : '确认移除'}
          </button>
        {:else}
          {#if contact.actions.includes('grant')}
            <button
              role="switch"
              aria-checked={contact.proactive}
              aria-label="允许主动私信"
              disabled={inbox.busy}
              onclick={() => inbox.change('grant')}
            >
              允许主动私信 <span>{contact.proactive ? '已开启' : '已关闭'}</span>
            </button>
          {/if}
          {#if contact.actions.includes('remove')}<button onclick={() => (confirming = 'remove')}>
              移除联系人
            </button>{/if}
          {#if contact.actions.includes('block')}<button onclick={() => (confirming = 'block')}>
              屏蔽
            </button>{/if}
          {#if contact.actions.includes('unblock')}<button
              disabled={inbox.busy}
              onclick={() => decide('unblock')}
            >
              解除屏蔽
            </button>{/if}
        {/if}
      </div>
    {:else if contact.actions.includes('accept')}
      <div class="options">
        <p>对方想在 Star Link 保持联系。</p>
        <button disabled={inbox.busy} onclick={() => decide('decline')}>拒绝</button>
        <button class="primary" disabled={inbox.busy} onclick={() => decide('accept')}>同意添加</button>
      </div>
    {:else if contact.actions.includes('cancel')}
      <div class="options" role="status">
        <p>已发出联系申请，等对方确认。</p>
        <button disabled={inbox.busy} onclick={() => decide('cancel')}>撤回申请</button>
      </div>
    {:else if contact.actions.includes('request')}
      <div class="options">
        <p>走远会结束私聊。双方添加后可离岛续聊。</p>
        <button class="primary" disabled={inbox.busy} onclick={() => decide('request')}>
          添加到 Star Link
        </button>
      </div>
    {:else if linked && game}
      <div class="options">
        <p>已添加到 Star Link</p>
        <a href={'/#dm=' + contact.thread_id} data-sveltekit-reload>离岛继续聊</a>
      </div>
    {/if}
    <div
      class="feed"
      bind:this={scrolling}
      role="log"
      aria-label={contact.name + '私信记录'}
      onscroll={({ currentTarget: el }) =>
        (atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 48)}
    >
      {#if inbox.before}
        <button class="earlier" disabled={inbox.busy} onclick={earlier}>更早的消息</button>
      {/if}
      {#each inbox.messages as message (message.message_id)}
        {@const mine = message.author_id === 'self'}
        <div class="message" class:mine data-message={message.message_id}>
          <p>{message.text}</p>
          <span>
            <time datetime={new Date(message.committed_at).toISOString()}>
              {clock.format(message.committed_at)}
            </time>
            {#if mine && message.message_id === last?.message_id}
              · 已保存{/if}
          </span>
        </div>
      {:else}
        <p class="empty">{canSend ? '你们可以单独聊了。附近的人听不到。' : '这段对话已结束。'}</p>
      {/each}
    </div>
    <div class="composer">
      {#if inbox.error}<p role="alert">
          {inbox.error} <button onclick={() => inbox.refresh()}>刷新</button>
        </p>{/if}
      {#if !atEnd && contact.unread}
        <button class="jump" onclick={end}>{contact.unread} 条新消息</button>
      {/if}
      {#if canSend}
        <p class="privacy">
          {#if !contact.online}对方离线，留言将在上线后可读。{:else if contact.agent}私信会交给对方的第三方程序。{:else}仅你们双方可见。{/if}
        </p>
        <form
          onsubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <textarea
            rows="1"
            aria-label="私信内容"
            placeholder={'给' + contact.name + '发私信'}
            maxlength="2000"
            bind:this={input}
            bind:value={drafts[contact.thread_id]}
            onkeydown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
                event.preventDefault();
                void send();
              }
            }}></textarea>
          <button
            class="primary"
            aria-label="发送私信"
            disabled={inbox.busy || !drafts[contact.thread_id]?.trim()}
          >
            {inbox.busy ? '处理中' : '发送'}
          </button>
        </form>
      {:else}
        <p class="privacy">已停止收发。重新建立联系需要再次在岛上相遇。</p>
      {/if}
    </div>
  </section>
{/if}

<style>
  .private {
    --text: #182e2c;
    --quiet: #506c64;
    --base: #fafbf7;
    --edge: #d7e2da;
    --surface: white;
    --ink: #15584d;
    --action: #185c51;
    --on-action: #fff;
    --received: #edf2eb;
    --alert: #9e3935;
    --gutter: clamp(16px, 4vw, 36px);
    display: flex;
    flex-direction: column;
    grid-row: 1/-1;
    background: var(--base);
    color: var(--text);
    min-height: 0;
    overflow: hidden;
    user-select: text;
  }
  .game {
    --text: #fff8df;
    --quiet: #c7ded8;
    --base: #102f37f7;
    --edge: #35545a;
    --surface: #24464e;
    --ink: #ffdb86;
    --action: #ffdb86;
    --on-action: #163539;
    --received: #24474c;
    --alert: #ffb7a6;
    --gutter: 20px;
    position: absolute;
    right: max(28px, env(safe-area-inset-right));
    top: 50%;
    transform: translateY(-50%);
    width: min(410px, 46vw);
    height: min(650px, 90dvh);
    border-radius: 18px;
    box-shadow: 0 14px 42px #061c2538;
  }
  .bar,
  .person,
  .options,
  form {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .bar {
    border-bottom: 1px solid var(--edge);
    padding: 14px var(--gutter);
    justify-content: space-between;
    min-height: 70px;
  }
  .person {
    flex: 1;
    min-width: 0;
  }
  .person div {
    min-width: 0;
  }
  .portrait {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    flex: none;
    border-radius: 50%;
    background: #bde5d5;
    color: #17473d;
    font-size: 1.13rem;
  }
  h2 {
    font-size: 1.05rem;
    font-weight: 620;
    margin: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .status,
  .privacy,
  .empty,
  .options,
  .message span {
    font-size: 0.8rem;
    color: var(--quiet);
  }
  .status {
    white-space: nowrap;
  }
  i {
    display: inline-block;
    vertical-align: 2px;
    width: 7px;
    height: 7px;
    margin-right: 4px;
    border-radius: 50%;
    background: var(--quiet);
  }
  i.online {
    background: #36a579;
  }
  .game i.online {
    background: #86ebbd;
  }
  button,
  a {
    display: inline-flex;
    align-items: center;
    color: var(--ink);
    font-size: 0.88rem;
    min-height: 38px;
    justify-content: center;
    white-space: nowrap;
  }
  button:hover:not(:disabled),
  a:hover {
    text-decoration: underline;
  }
  .manage {
    padding: 0;
  }
  .back {
    padding: 0 4px;
    text-decoration: none;
  }
  .game .back {
    width: 36px;
  }
  .options {
    flex-wrap: wrap;
    background: var(--surface);
    padding: 8px var(--gutter);
    gap: 6px 14px;
  }
  .options p {
    flex: 1 1 120px;
  }
  .options button {
    font-size: 0.83rem;
  }
  .options span {
    margin-left: 7px;
  }
  .options .danger,
  [role='alert'] {
    color: var(--alert);
  }
  .primary {
    background: var(--action);
    color: var(--on-action);
    padding: 0 14px;
    border-radius: 10px;
    font-weight: 600;
  }
  .primary:hover:not(:disabled) {
    text-decoration: none;
    filter: brightness(1.07);
  }
  .feed {
    overflow: auto;
    flex: 1;
    padding: 20px var(--gutter) 4px;
    overscroll-behavior: contain;
  }
  .empty,
  .earlier {
    margin: 26px auto;
    text-align: center;
  }
  .message,
  .composer {
    max-width: 720px;
    margin: 0 auto;
    width: 100%;
  }
  .message {
    display: flex;
    align-items: flex-start;
    flex-direction: column;
    gap: 4px;
    margin-bottom: 16px;
  }
  .message p {
    padding: 10px 14px;
    background: var(--received);
    border-radius: 3px 14px 14px;
    max-width: 82%;
    line-height: 1.55;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
  .message span {
    padding: 0 5px;
    font-size: 0.73rem;
  }
  .mine {
    align-items: flex-end;
  }
  .mine p {
    background: var(--action);
    color: var(--on-action);
    border-radius: 14px 3px 14px 14px;
  }
  .game .mine p {
    background: #146454;
    color: #fffae9;
  }
  .composer {
    padding: 10px var(--gutter) max(22px, env(safe-area-inset-bottom));
  }
  .composer p {
    margin-bottom: 8px;
  }
  form {
    align-items: flex-end;
    min-height: 0;
    background: var(--surface);
    border: 1px solid var(--edge);
    padding: 8px;
    border-radius: 14px;
  }
  form:focus-within {
    border-color: var(--ink);
  }
  textarea {
    field-sizing: content;
    resize: none;
    font: inherit;
    color: var(--text);
    width: 100%;
    min-width: 0;
    padding: 7px;
    border: 0;
    background: none;
    outline: 0;
    line-height: 1.5;
    max-height: 110px;
    min-height: 38px;
  }
  textarea::placeholder {
    color: var(--quiet);
  }
  .jump {
    margin: 0 auto;
  }
  @media (max-width: 760px) {
    .game {
      inset: auto 0 0;
      transform: none;
      width: 100%;
      height: min(69dvh, 530px);
      border-radius: 18px 18px 0 0;
      --gutter: 16px;
    }
    .bar {
      min-height: 58px;
      padding-block: 9px;
    }
    .portrait {
      display: none;
    }
    .feed {
      padding-top: 12px;
    }
    .message {
      margin-bottom: 10px;
    }
    .composer {
      padding-block: 8px max(12px, env(safe-area-inset-bottom));
    }
  }
  @media (max-height: 530px) {
    .game {
      height: 100dvh;
    }
    .bar {
      min-height: 44px;
      padding-block: 4px;
    }
    .portrait {
      display: none;
    }
    h2 {
      font-size: 0.92rem;
    }
    .privacy {
      font-size: 0.74rem;
    }
    .composer,
    .options {
      padding-block: 4px;
    }
  }
</style>
