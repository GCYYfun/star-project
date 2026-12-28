<script lang="ts">
  import { onMount } from 'svelte';
  import ArrowUp from '@lucide/svelte/icons/arrow-up';
  import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right';
  import Bell from '@lucide/svelte/icons/bell';
  import Compass from '@lucide/svelte/icons/compass';
  import Flame from '@lucide/svelte/icons/flame';
  import UserPlus from '@lucide/svelte/icons/user-plus';
  import X from '@lucide/svelte/icons/x';
  import LampWallUp from '@lucide/svelte/icons/lamp-wall-up';
  import Sailboat from '@lucide/svelte/icons/sailboat';
  import type { Contact } from '@star/contacts';
  import ProjectReview from '@star/contacts/ProjectReview.svelte';
  import Invitations from '@star/contacts/Invitations.svelte';
  import type { PlayerSession as Session } from './player-session';

  let {
    session,
    contact,
    dismiss,
    travel,
    watch,
    watching,
    draft = $bindable('')
  }: {
    session: Session;
    contact: Contact;
    dismiss: () => void;
    travel: (site: string) => void;
    watch: () => void;
    watching: boolean;
    draft: string;
  } = $props();

  let thread: HTMLDivElement;
  let closeButton: HTMLButtonElement;
  let following = true;
  let action = $state('');
  let notify = $state(false);
  const lines = $derived(session.lines.filter((line) => line.contact === contact.id));
  const trip = $derived(session.journey?.guide === contact.id ? session.journey : null);
  const pending = $derived(session.pending.includes(contact.id));
  const proposal = $derived(session.proposal?.resident === contact.id ? session.proposal : null);
  const busy = $derived(!session.connected || !!action || watching);
  const clock = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });

  onMount(() => {
    closeButton.focus({ preventScroll: true });
    const observer = new ResizeObserver(follow);
    observer.observe(thread);
    return () => observer.disconnect();
  });

  // Keep an older passage in view if the reader has scrolled back.
  function follow() {
    if (following) thread.scrollTop = thread.scrollHeight;
  }
  $effect(() => {
    if (lines.at(-1)?.mine) following = true;
    if (lines.length || pending || proposal) follow();
  });

  async function run(kind: 'send' | 'add' | 'light' | 'invite' | 'cancel') {
    if (busy) return;
    action = kind;
    if (kind === 'send') {
      const message = draft;
      if (message.trim() && !pending && (await session.send(contact.id, message)) && draft === message)
        draft = '';
    } else if (kind === 'invite') {
      await session.explore(contact.id);
    } else if (kind === 'cancel') {
      if (trip) await session.withdraw(trip);
    } else if (kind === 'add') {
      await session.add(contact.id);
    } else {
      if (await session.light(contact.id, contact.linked && notify)) notify = false;
    }
    action = '';
  }
</script>

<section class="conversation" aria-label={'与' + contact.name + '的对话'}>
  <div class="head">
    <span class="portrait" class:ferry={contact.id === 'ferryman'}>
      {#if contact.id === 'keeper'}<LampWallUp size={24} />{:else}<Sailboat size={24} />{/if}
    </span>
    <div class="who">
      <strong>{contact.name}</strong>
      <small title={contact.activity}>{contact.activity || contact.title}</small>
    </div>
    {#if contact.linked}
      <a href={'/?contact=' + contact.id} data-sveltekit-reload>
        去 Star Link 继续聊 <ArrowUpRight size={16} />
      </a>
    {:else}
      <button class="add" disabled={busy} onclick={() => run('add')}>
        <UserPlus size={16} />{action === 'add' ? '添加中…' : '添加到 Star Link'}
      </button>
    {/if}
    <button class="close" aria-label="收起对话" bind:this={closeButton} onclick={dismiss}>
      <X size={20} />
    </button>
  </div>
  <div
    class="history"
    role="log"
    aria-label="聊天记录"
    bind:this={thread}
    onscroll={() => (following = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 48)}
  >
    {#each lines as line, i (line.id)}
      <div class="line" class:mine={line.mine}>
        {#if !i || line.source !== lines[i - 1].source || line.time - lines[i - 1].time > 300000}
          <small>
            <time datetime={new Date(line.time).toISOString()}>
              {clock.format(line.time)}
            </time>{line.source === 'link' ? ' · Star Link' : ''}
          </small>
        {/if}
        <p>{line.text}</p>
      </div>
    {:else}
      <p class="bio">{contact.bio}</p>
    {/each}
    {#if proposal}<ProjectReview {session} offer={proposal} />{/if}
    {#if pending}<small role="status">{contact.name}正在回复…</small>{/if}
  </div>
  {#if session.error}<div role="alert">{session.error}</div>{/if}
  {#if contact.linked}
    <div class="notice">
      <label>
        <input
          type="checkbox"
          aria-label="河灯漂过浮标时，在 Star Link 提醒我"
          bind:checked={notify}
          disabled={busy}
        />河灯漂过浮标提醒
      </label>
      <Invitations {session} resident={contact.id} disabled={busy} />
    </div>
  {/if}
  <div class="choices">
    {#if contact.id === 'keeper'}
      <button
        disabled={busy}
        aria-label="委托守塔人"
        title="允许守塔人在星渡号靠岸时提醒我"
        onclick={watch}
      >
        <Bell size={15} />{watching ? '正在委托…' : '委托守塔人'}<span>到港提醒</span>
      </button>
    {/if}
    {#if contact.linked && !session.journey}
      <button disabled={busy || pending} onclick={() => run('invite')}>
        <Compass size={15} />{action === 'invite' ? '邀请中…' : '结伴探险'}
      </button>
    {:else if trip}
      {#if trip.site}
        <button class="travel" disabled={busy} onclick={() => trip?.site && travel(trip.site)}>
          <Compass size={15} />前往{trip.destination}
        </button>
      {:else}
        <button disabled={busy} onclick={() => run('cancel')}>等待选址 · 取消</button>
      {/if}
    {/if}
    <button disabled={busy} onclick={() => run('light')}>
      <Flame size={16} />{action === 'light' ? '放灯中…' : '一起放河灯'}
    </button>
  </div>
  <form
    onsubmit={(e) => {
      e.preventDefault();
      void run('send');
    }}
  >
    <textarea
      rows="1"
      maxlength="1000"
      aria-label="消息"
      placeholder={'给' + contact.name + '发消息…'}
      bind:value={draft}
      onkeydown={(e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
          e.preventDefault();
          void run('send');
        }
      }}></textarea>
    <button aria-label="发送" disabled={busy || pending || !draft.trim()}>
      <ArrowUp size={20} strokeWidth={2.6} />
    </button>
  </form>
</section>

<style>
  .conversation {
    --review-text: #152a31;
    position: absolute;
    right: 4.2vw;
    bottom: max(5dvh, env(safe-area-inset-bottom));
    width: min(416px, 47vw);
    height: min(484px, 100dvh - 120px);
    padding: 0 17px 17px;
    display: flex;
    flex-direction: column;
    border-radius: 18px;
    background: #132e35fa;
    box-shadow: 0 15px 42px #070b2a70;
    color: #fff6e1;
    animation: arrive 0.24s cubic-bezier(0.16, 1, 0.3, 1);
  }
  @keyframes arrive {
    from {
      transform: translateY(15px);
      opacity: 0.65;
      box-shadow: 0 8px 14px #070b2a33;
    }
  }
  .head {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 14px 0;
    border-bottom: 1px solid #c0c1eb26;
  }
  .portrait {
    display: grid;
    place-items: center;
    color: var(--gold);
    width: 44px;
    height: 44px;
    background: #593d4c;
    border-radius: 11px;
    flex: none;
  }
  .portrait.ferry {
    background: #2e4c5f;
  }
  .who {
    min-width: 0;
    flex: 1;
  }
  strong {
    display: block;
    font-size: 1.04rem;
  }
  small {
    display: block;
    color: #bbcfcf;
    font-size: 0.78rem;
    font-variant-numeric: tabular-nums;
  }
  .who small {
    white-space: nowrap;
    text-overflow: ellipsis;
    overflow: hidden;
  }
  .head a,
  .add {
    color: var(--gold);
    font-size: 0.81rem;
    gap: 4px;
    padding: 0;
    min-height: 38px;
    flex: none;
  }
  .head a:hover,
  .add:hover {
    text-decoration: underline;
  }
  .head .close {
    position: static;
    margin-right: -7px;
    flex: none;
  }
  .history {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    margin: 0 -6px;
    padding: 13px 6px;
  }
  .line {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 5px;
    margin-bottom: 10px;
  }
  .line:last-child {
    margin-bottom: 0;
  }
  .line.mine {
    align-items: flex-end;
  }
  .line small {
    font-size: 0.72rem;
    align-self: center;
    margin-bottom: 2px;
  }
  .line p {
    border-radius: 4px 14px 14px 14px;
    padding: 9px 13px;
    max-width: 89%;
    background: #28474a;
    font-size: 0.94rem;
    line-height: 1.6;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .mine p {
    border-radius: 14px 4px 14px 14px;
    background: #ffe0a5;
    color: #332336;
  }
  .bio {
    font-size: 0.9rem;
    color: #d6daf4;
  }
  [role='alert'] {
    font-size: 0.81rem;
    color: #ffc4ab;
    padding-bottom: 5px;
  }
  .choices {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding: 5px 0 10px;
  }
  .notice label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 30px;
    cursor: pointer;
  }
  .notice {
    display: flex;
    justify-content: space-between;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    font-size: 0.79rem;
    color: #e2dfed;
    min-height: 28px;
    cursor: pointer;
  }
  .notice input {
    margin: 0;
    width: 15px;
    height: 15px;
    accent-color: var(--gold);
  }
  .choices button {
    font-size: 0.8rem;
    border-radius: 9px;
    padding: 0 10px;
    min-height: 37px;
    gap: 5px;
    background: #264449;
    color: var(--gold);
  }
  .choices .travel {
    background: #326151;
  }
  .choices:has(button:nth-child(3)) span {
    display: none;
  }
  .choices button:hover {
    background: #353a5d;
  }
  .choices span {
    color: #e2d8cb;
    font-size: 0.75rem;
  }
  form {
    display: flex;
    align-items: flex-end;
    padding: 6px;
    gap: 6px;
    border-radius: 13px;
    border: 1px solid #9498be73;
    background: #102329;
  }
  form:focus-within {
    border-color: var(--gold);
  }
  textarea {
    font: inherit;
    resize: none;
    flex: 1;
    min-width: 0;
    field-sizing: content;
    outline: none;
    background: none;
    color: inherit;
    border: 0;
    min-height: 35px;
    max-height: 74px;
    padding: 6px;
  }
  form button {
    height: 35px;
    width: 35px;
    border-radius: 9px;
    background: var(--gold);
    color: #322233;
  }
  form button:disabled {
    background: #323858;
    color: #c1c6df;
    cursor: default;
  }
  form button:not(:disabled):hover {
    background: #ffe7b3;
  }
  @media (max-width: 790px), (max-aspect-ratio: 4/5) {
    .conversation {
      right: 3vw;
      width: 94vw;
      height: var(--panel-height);
      bottom: var(--panel-gap);
      padding: 0 12px 11px;
      max-height: 96dvh;
    }
    .head {
      gap: 8px;
      padding: 9px 0;
    }
    .portrait {
      width: 39px;
      height: 39px;
    }
    .head a,
    .add {
      font-size: 0.76rem;
    }
    .history {
      padding-block: 9px;
    }
    .choices {
      gap: 6px;
      padding: 4px 0 7px;
    }
    .choices button {
      padding: 0 8px;
    }
    .line p {
      font-size: 0.9rem;
      padding: 7px 11px;
    }
  }
  @media (max-width: 385px), (max-height: 470px) {
    .choices:has(button:nth-child(3)) button {
      padding: 0 7px;
    }
    .choices:has(button:nth-child(3)) :global(svg) {
      display: none;
    }
  }
  @media (max-width: 359px) {
    .choices span {
      display: none;
    }
    .head {
      gap: 5px;
    }
    .portrait {
      width: 31px;
      height: 31px;
    }
  }
  @media (max-height: 540px) and (min-aspect-ratio: 6/5) {
    .conversation {
      right: 2vw;
      width: min(46vw, 420px);
      height: 96dvh;
      bottom: 2dvh;
      padding: 0 10px 10px;
    }
    .head {
      padding: 6px 0;
      gap: 6px;
    }
    .choices {
      padding: 3px 0 7px;
    }
    .choices span {
      display: none;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .conversation {
      animation: none;
    }
  }
</style>
