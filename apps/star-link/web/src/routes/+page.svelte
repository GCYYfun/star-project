<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import { replaceState } from '$app/navigation';
  import { page } from '$app/state';
  import Archive from '@lucide/svelte/icons/archive';
  import ArrowLeft from '@lucide/svelte/icons/arrow-left';
  import ArrowUp from '@lucide/svelte/icons/arrow-up';
  import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right';
  import Bell from '@lucide/svelte/icons/bell';
  import BellRing from '@lucide/svelte/icons/bell-ring';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import Radio from '@lucide/svelte/icons/radio';
  import Sailboat from '@lucide/svelte/icons/sailboat';
  import Ship from '@lucide/svelte/icons/ship';
  import Sparkle from '@lucide/svelte/icons/sparkle';
  import Sun from '@lucide/svelte/icons/sun';
  import Waves from '@lucide/svelte/icons/waves';
  import X from '@lucide/svelte/icons/x';
  import { Session } from '@star/contacts';
  import DirectChat from '@star/contacts/DirectChat.svelte';
  import ProjectReview from '@star/contacts/ProjectReview.svelte';
  import { ReadPositions, readArchive, type LegacyLine } from '$lib/link.svelte';
  import Avatar from '$lib/Avatar.svelte';
  import Memories from '$lib/Memories.svelte';
  import Devices from '$lib/Devices.svelte';
  import IslandStatus from '$lib/IslandStatus.svelte';
  import MessageList from '$lib/MessageList.svelte';
  import './style.css';

  const session = new Session('link');
  const drafts = $state<Record<string, string>>({});
  let selected = $state('assistant');
  let archive = $state.raw<LegacyLine[]>([]);
  let archived = $state(false);
  let details = $state(false);
  let confirming = $state(false);
  let changing = $state(false);
  let managing = $state(false);
  let sending = $state<string[]>([]);
  let visible = $state<DocumentVisibilityState>('visible');
  let atEnd = $state(true);
  let feed = $state<HTMLDivElement>();
  let input = $state<HTMLTextAreaElement>();

  const read = $derived(new ReadPositions(session.id));
  const directOnly = $derived(session.ac?.residents === false);
  const external = $derived(!archived && session.direct.current);
  const contacts = $derived(
    read.summarize(
      session.contacts.filter((c) => c.id === 'assistant' || c.id === 'keeper' || c.linked),
      session.lines
    )
  );
  const current = $derived(
    contacts.find((c) => c.id === selected) ?? contacts.find((c) => c.id === 'assistant')
  );
  const active = $derived(current?.id ?? 'assistant');
  const helper = $derived(active === 'assistant');
  const unavailable = $derived(session.contacts.find((c) => c.id === selected && selected !== active));
  const keeper = $derived(contacts.find((c) => c.id === 'keeper'));
  const title = $derived(
    archived
      ? '本机旧记录'
      : external
        ? external.name
        : directOnly
          ? '岛上的联系人'
          : (current?.name ?? '个人助手')
  );
  const messages = $derived(archived ? archive : (current?.thread ?? []));
  const proposal = $derived(
    !archived && session.proposal?.resident === active ? session.proposal : null
  );
  const latest = $derived(messages.at(-1)?.id);
  const notification = $derived(
    contacts
      .filter((c) => c.unread && (archived || c.id !== active))
      .sort((a, b) => (b.incoming?.time ?? 0) - (a.incoming?.time ?? 0))[0]
  );
  const waiting = $derived(session.pending.includes(active));
  const blocked = $derived(
    !session.connected || !current || waiting || sending.includes(active) || managing
  );
  const query = $derived(helper ? '帮我问问守塔人，星渡号在哪？' : '星渡号停在哪个码头？');
  const reminder = $derived(helper ? '请守塔人在星渡号靠岸时提醒我。' : '星渡号靠岸时提醒我。');

  onMount(() => {
    const url = new URL(location.href);
    selected =
      new URLSearchParams(url.hash.slice(1)).get('dm') || url.searchParams.get('contact') || 'assistant';
    archive = readArchive();
    session.start();
    return () => session.stop();
  });

  $effect(() => {
    const owner = session.id;
    if (!owner) return;
    const positions = read;
    const load = () => positions.load(session.contacts);
    untrack(load);
    window.addEventListener('storage', load);
    return () => window.removeEventListener('storage', load);
  });

  $effect(() => {
    if (!session.ac || !session.direct.ready) return;
    const items = session.direct.contacts;
    const target =
      items.find((item) => item.thread_id === selected) ?? (directOnly ? items[0] : undefined);
    const id = target?.thread_id ?? '';
    if (id !== session.direct.selected) {
      if (id) selected = id;
      untrack(() => void session.direct.select(id));
    }
  });

  $effect(() => {
    if (
      !archived &&
      !external &&
      selected === active &&
      visible === 'visible' &&
      atEnd &&
      current?.incoming
    )
      read.mark(current.incoming);
  });

  let lastView = '';
  $effect(() => {
    const view = archived ? 'archive' : external ? external.thread_id : active;
    const tail = latest;
    const changed = view !== lastView;
    lastView = view;
    if (changed || (tail && untrack(() => atEnd || messages.at(-1)?.mine))) scrollToEnd();
  });

  async function earlier() {
    if (!feed) return;
    const thread = active;
    const height = feed.scrollHeight;
    const top = feed.scrollTop;
    await session.earlier(thread);
    await tick();
    if (active === thread && feed) feed.scrollTop = top + feed.scrollHeight - height;
  }

  async function scrollToEnd() {
    atEnd = true;
    await tick();
    if (feed) feed.scrollTop = feed.scrollHeight;
  }

  function select(id: string) {
    archived = details = confirming = false;
    selected = id;
    const url = new URL(location.href);
    const direct = session.direct.contacts.some((item) => item.thread_id === id);
    url.hash = direct ? new URLSearchParams({ dm: id }).toString() : '';
    if (id === 'assistant' || direct) url.searchParams.delete('contact');
    else url.searchParams.set('contact', id);
    replaceState(url, page.state);
    void scrollToEnd();
  }

  async function submit(text: string, optIn = false, typed = false) {
    if (blocked || !text?.trim()) return;
    const id = active;
    sending.push(id);
    if (optIn) changing = true;
    try {
      if ((await session.send(id, text, optIn)) && typed) {
        if (drafts[id] === text) drafts[id] = '';
        if (id === active && !archived) input?.focus();
      }
    } finally {
      sending = sending.filter((who) => who !== id);
      if (optIn) changing = false;
    }
  }

  async function togglePermission() {
    changing = true;
    try {
      await session.permission('keeper', !keeper?.enabled);
    } finally {
      changing = false;
    }
  }

  async function updateContact(id: string, add: boolean) {
    managing = true;
    try {
      if (await (add ? session.add(id) : session.remove(id))) {
        if (!add) delete drafts[id];
        if (selected === id && !archived) select(add ? id : 'assistant');
      }
    } finally {
      managing = false;
    }
  }
</script>

<svelte:head>
  <link rel="icon" href="/orbit.svg" />
  <title>Star Link · {title}</title>
  <meta name="description" content="让个人助手替你联系守塔人，也可以和在星港认识的朋友接着聊。" />
</svelte:head>
<svelte:document bind:visibilityState={visible} />

<div class="shell">
  <aside>
    <div class="brand"><Sparkle size={23} fill="currentColor" strokeWidth={1.5} />Star Link</div>
    <nav aria-label="会话">
      {#each contacts as contact (contact.id)}
        <button
          aria-pressed={!archived && !external && contact.id === active}
          onclick={() => select(contact.id)}
        >
          <Avatar id={contact.id} />
          <span class="name">
            <strong>{contact.name}</strong>
            <small>
              {session.pending.includes(contact.id)
                ? '正在回复…'
                : contact.thread.at(-1)?.text ||
                  (contact.id === 'assistant' ? '委托与查询' : contact.title)}
            </small>
          </span>
          {#if contact.unread}
            <span class="count" aria-label={contact.unread + ' 条未读'}>
              {contact.unread > 99 ? '99+' : contact.unread}
            </span>
          {/if}
        </button>
      {/each}
      {#each session.direct.contacts as person (person.thread_id)}
        {@const duplicate =
          contacts.some((c) => c.name === person.name) ||
          session.direct.contacts.some(
            (c) => c.name === person.name && c.thread_id !== person.thread_id
          )}
        <button
          aria-pressed={!archived && person.thread_id === session.direct.selected}
          onclick={() => select(person.thread_id)}
        >
          <span class="avatar sea" aria-hidden="true">{Array.from(person.name)[0]}</span>
          <span class="name">
            <strong>{person.name}{duplicate ? ' · ' + person.thread_id.slice(-6) : ''}</strong>
            <small>
              {person.agent ? '第三方 AC' : '玩家'} · {person.state === 'blocked'
                ? '已屏蔽'
                : person.state === 'removed'
                  ? '已移除'
                  : person.online
                    ? '在线'
                    : '离线'}
            </small>
          </span>
          {#if person.unread}
            <span class="count" aria-label={person.unread + ' 条未读'}>
              {person.unread > 99 ? '99+' : person.unread}
            </span>
          {/if}
        </button>
      {/each}
    </nav>
    <div class="account">
      {#if session.name}<span class="player" title={session.name}>{session.name}</span>{/if}
      {#if archive.length}
        <button
          class="archive"
          aria-label="本机旧记录"
          title="本机旧记录"
          aria-pressed={archived}
          onclick={() => {
            archived = !archived;
            details = confirming = false;
          }}
        >
          <Archive size={17} /><span>本机旧记录</span>
        </button>
      {/if}
      {#if !external && !directOnly}<Memories {session} {active} />{/if}
      <Devices {session} />
    </div>
    <div class="connection" role="status">
      <Radio size={16} />
      {session.connected ? '已连接' : '连接中…'}<span
        title={session.decisionModel
          ? '对话 ' + session.model + ' · 决策 ' + session.decisionModel
          : session.model}
      >
        {session.model}
      </span>
    </div>
  </aside>

  <main>
    {#if external}
      <DirectChat inbox={session.direct} world={session.ac?.world} />
    {:else if directOnly && !archived}
      <div class="island-invite">
        <Waves size={34} />
        <h1>岛上的联系人</h1>
        {#if session.direct.error}
          <p role="alert">{session.direct.error}</p>
          <button onclick={() => session.direct.refresh()}>重新加载会话</button>
        {:else if !session.direct.ready}
          <p role="status">正在同步会话…</p>
        {:else}
          <p>已有联系人？用「连接设备」配对原来的身份。</p>
          {#if session.ac?.world}
            <p>在岛上单独聊，双方添加后就能在这里接着聊。</p>
            <a class="enter-game" href="/game/" data-sveltekit-reload>
              进入星港 <ArrowUpRight size={17} />
            </a>
          {/if}
        {/if}
      </div>
    {:else}
      <div>
        <header>
          <div class="heading">
            <h1>
              {#if archived}
                <button onclick={() => select(selected)} title="返回会话">
                  <ArrowLeft size={18} />{title}
                </button>
              {:else if !helper}
                <button
                  onclick={() => {
                    details = !details;
                    confirming = false;
                  }}
                  aria-expanded={details}
                  aria-controls="contact-details"
                  title="查看联系人资料"
                >
                  {title}<ChevronDown size={16} />
                </button>
              {:else}
                {title}
              {/if}
            </h1>
            {#if !helper && !archived}
              <span class="task" title={current?.activity}>
                {current?.linked ? current.activity : current?.met ? '来自 Star Game' : '星港推荐'}
              </span>
            {:else if !archived && session.name}
              <span class="mobile-name">{session.name}</span>
            {/if}
          </div>
          <a class="enter-game" href="/game/" rel="external" data-sveltekit-reload>
            <Waves size={17} />{session.name ? '返回星港' : '进入星港'}
          </a>
          <button
            class="toggle"
            role="switch"
            aria-checked={!!keeper?.enabled}
            aria-label="到港提醒"
            aria-busy={changing}
            title={keeper?.enabled ? '关闭并取消尚未发送的提醒' : '允许守塔人主动发来到港消息'}
            disabled={!session.connected || !keeper || changing}
            onclick={togglePermission}
          >
            {#if keeper?.enabled}<BellRing size={17} />{:else}<Bell size={17} />{/if}
            到港提醒<span class="track"></span>
          </button>
        </header>
        {#if details && current && !helper && !archived}
          <section class="profile" id="contact-details">
            <div>
              <strong>{current.title}</strong>
              <p>{current.bio}</p>
              <IslandStatus {session} person={current} />
            </div>
            {#if current.linked}
              {#if confirming}
                <div class="actions">
                  <span>
                    移除后将停止探险、共建与主动提醒，历史消息保留。{active === 'keeper'
                      ? '仍可通过个人助手联系公共船讯服务。'
                      : ''}
                  </span>
                  <button disabled={managing} onclick={() => (confirming = false)}>取消</button>
                  <button
                    class="danger"
                    disabled={managing || !session.connected}
                    onclick={() => updateContact(active, false)}
                  >
                    确认移除
                  </button>
                </div>
              {:else}
                <button disabled={managing} onclick={() => (confirming = true)}>移除联系人</button>
              {/if}
            {:else if current.met && !current.linked}
              <button
                disabled={managing || !session.connected}
                onclick={() => updateContact(active, true)}
              >
                添加联系人
              </button>
            {/if}
          </section>
        {:else if archived}
          <div class="notice">这里的旧对话只保存在本机，无法继续发送消息。</div>
        {:else if unavailable}
          <div class="notice">
            {#if unavailable.met}
              <span>添加{unavailable.name}后就能继续聊天。</span>
              <button
                disabled={managing || !session.connected}
                onclick={() => updateContact(selected, true)}
              >
                添加联系人
              </button>
            {:else}
              <span>请先到星港认识{unavailable.name}，再添加为联系人。</span>
            {/if}
            <button aria-label="关闭提示" onclick={() => select('assistant')}><X size={17} /></button>
          </div>
        {/if}
      </div>

      <div
        class="scroll"
        bind:this={feed}
        role="log"
        aria-label={title + '消息'}
        onscroll={({ currentTarget: el }) => {
          atEnd = el.scrollHeight - el.clientHeight - el.scrollTop < 48;
        }}
      >
        {#if !archived && session.older[active]}
          <button class="earlier" disabled={!!session.loading || !session.connected} onclick={earlier}>
            {session.loading ? '读取中…' : '更早的消息'}
          </button>
        {/if}
        {#if messages.length}
          <MessageList {messages} />
          {#if proposal}
            <div class="messages decision">
              <ProjectReview {session} offer={proposal} />
            </div>
          {/if}
        {:else}
          <section class="intro">
            {#if helper}
              <svg class="mark" viewBox="0 0 132 100" fill="none" aria-hidden="true">
                <circle cx="66" cy="50" r="44" fill="#e7f1e8" />
                <g transform="rotate(-26 66 50)">
                  <ellipse cx="66" cy="50" rx="63" ry="19" stroke="#226559" stroke-width="1.7" />
                  <circle cx="115" cy="38" r="5" fill="#efb657" />
                </g>
                <path
                  d="M66 14C69 39 73 45 98 49C73 52 69 58 66 84C63 58 59 52 34 49C59 45 63 39 66 14"
                  fill="#185c51"
                />
                <path d="M34 18v14M27 25h14" stroke="#185c51" stroke-linecap="round" stroke-width="2" />
              </svg>
            {:else}
              <div class="beacon" class:ferry={active === 'ferryman'}>
                {#if active === 'ferryman'}<Ship size={42} strokeWidth={1.5} />{:else}<Sun
                    size={42}
                    strokeWidth={1.5}
                  />{/if}
                <Waves size={48} strokeWidth={1.5} />
              </div>
            {/if}
            <h2>
              {helper
                ? '想让我帮你做什么？'
                : active === 'keeper'
                  ? '这里是星港灯塔'
                  : '和' + title + '接着聊吧'}
            </h2>
            <p>
              {helper
                ? '我可以替你联系守塔人，打听星渡号的行程。'
                : active === 'keeper'
                  ? '直接问守塔人渡船的位置，也可以请他在船靠岸时联系你。'
                  : current?.bio}
            </p>
          </section>
        {/if}
      </div>

      <footer>
        {#if notification?.incoming}
          <button class="alert" onclick={() => select(notification.id)}>
            <Avatar id={notification.id} /><strong>{notification.name}</strong><span>
              {notification.incoming.text}
            </span><ChevronRight size={18} />
          </button>
        {/if}
        {#if session.error}<p role="alert">{session.error}</p>{/if}
        {#if !archived}
          {#if !atEnd && current?.unread}
            <button class="jump" onclick={scrollToEnd}>
              {current.unread} 条新消息<ChevronDown size={15} />
            </button>
          {/if}
          {#if waiting || sending.includes(active)}
            <p class="pending" role="status">{waiting ? '正在等' + title + '回复…' : '正在发送…'}</p>
          {/if}
          <div class="suggestions">
            {#if current?.linked && current?.met && session.journey?.guide === active}
              <button
                onclick={() => {
                  details = true;
                  confirming = false;
                }}
              >
                <Waves size={16} />{session.journey.destination
                  ? '探险 · ' + session.journey.destination
                  : '查看探险邀请'}
              </button>
            {:else if current?.linked && session.works.some((w) => !w.completed)}
              <button
                onclick={() => {
                  details = !details;
                  confirming = false;
                }}
              >
                <Waves size={16} />查看共建
              </button>
              <button disabled={blocked} onclick={() => submit('最近在岛上做什么？')}>问问近况</button>
            {:else if helper || active === 'keeper'}
              <button disabled={blocked} onclick={() => submit(query)}>
                <Sailboat size={16} />{helper ? '向守塔人打听船讯' : '渡船停在哪？'}
              </button>
              {#if helper}
                <button
                  disabled={blocked}
                  onclick={() => submit('请替我问问守塔人，岛上的工程进展如何？')}
                >
                  <Waves size={16} />问问岛上进展
                </button>
              {/if}
              <button disabled={blocked || changing || !keeper} onclick={() => submit(reminder, true)}>
                <Bell size={16} />{keeper?.enabled ? '船到时提醒我' : '开启并委托到港提醒'}
              </button>
            {:else if active === 'ferryman'}
              <button disabled={blocked} onclick={() => submit('今天海上怎么样？')}>
                <Waves size={16} />今天海上怎么样？
              </button>
              <button disabled={blocked} onclick={() => submit('最近船上有什么新鲜事？')}>
                <Ship size={16} />聊聊船上见闻
              </button>
            {/if}
          </div>
          <form
            onsubmit={(e) => {
              e.preventDefault();
              void submit(drafts[active], false, true);
            }}
          >
            <textarea
              rows="2"
              maxlength="1000"
              bind:this={input}
              bind:value={drafts[active]}
              aria-label="消息"
              placeholder={'发消息给' + title + '…'}
              onkeydown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}></textarea>
            {#if drafts[active]?.length > 900}<span class="limit">
                {drafts[active].length}/1000
              </span>{/if}
            <button class="send" disabled={blocked || !drafts[active]?.trim()} aria-label="发送">
              <ArrowUp size={21} strokeWidth={2.25} />
            </button>
          </form>
        {/if}
      </footer>
    {/if}
  </main>
</div>
