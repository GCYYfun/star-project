<script lang="ts">
  import MessageCircle from '@lucide/svelte/icons/message-circle';
  import Search from '@lucide/svelte/icons/search';
  import X from '@lucide/svelte/icons/x';
  import { title, type Conversation } from './conversation.js';

  let {
    chats,
    current,
    select,
    live
  }: {
    chats: Conversation[];
    current: number;
    select: (index: number) => void;
    live: boolean;
  } = $props();

  const history = $derived(
    chats
      .map((c, index) => ({ c, index }))
      .reverse()
      .filter(({ c }) => c.turns.length || c.draft.trim() || c.files.length)
  );
  let query = $state('');

  const search = $derived(query.trim().toLowerCase());
  const filtered = $derived(
    search ? history.filter(({ c }) => title(c).toLowerCase().includes(search)) : history
  );
</script>

<div popover="auto" id="history" class={{ live }} ontoggle={() => (query = '')} aria-label="历史对话">
  <div class="history-heading">
    <h2>历史对话</h2>
    {#if live}
      <button
        type="button"
        class="icon-btn"
        popovertarget="history"
        popovertargetaction="hide"
        aria-label="关闭历史对话"
      >
        <X size={18} />
      </button>
    {/if}
  </div>
  {#if live && history.length}
    <label class="filter">
      <Search size={16} /><input
        type="search"
        bind:value={query}
        placeholder="搜索对话"
        aria-label="搜索对话"
      />
    </label>
  {/if}
  <div class="sessions">
    {#each filtered as { c, index }}
      <button
        type="button"
        popovertarget="history"
        popovertargetaction="hide"
        onclick={() => select(index)}
        aria-current={current === index}
      >
        <MessageCircle size={16} />
        <span>{title(c)}</span>
      </button>
    {:else}
      <p>{query.trim() ? '没有找到对话' : '还没有对话'}</p>
    {/each}
  </div>
  {#if live}<small>刷新页面后，对话记录会清空</small>{/if}
</div>

<style>
  .history-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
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
  #history .sessions button {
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
  #history.live:popover-open {
    display: flex;
    flex-direction: column;
    gap: 14px;
    inset: 0 auto 0 0;
    padding: 18px 14px;
    width: min(324px, 100% - 30px);
    height: 100dvh;
    max-height: none;
    border-radius: 0;
    border: 0;
    border-right: 1px solid var(--line);
    background: var(--card);
  }
  #history.live::backdrop {
    background: light-dark(#0002, #0007);
  }
  #history.live h2 {
    padding-block: 0;
    font-size: 16px;
  }
  .filter {
    display: flex;
    align-items: center;
    gap: 9px;
    border: 1px solid var(--line);
    border-radius: 11px;
    padding: 9px 12px;
    margin: 0 4px;
  }
  .filter:focus-within {
    border-color: var(--muted);
  }
  .filter input {
    background: none;
    font-size: 14px;
    width: 100%;
    min-width: 0;
    border: 0;
    padding: 0;
    outline: 0;
  }
  .live .sessions {
    overflow: auto;
    flex: 1;
  }
  #history small {
    font-size: 12px;
    color: var(--muted);
    padding: 0 10px max(4px, env(safe-area-inset-bottom));
  }
  @media (max-width: 580px) {
    #history {
      inset: 54px 16px auto auto;
    }
  }
  #history button:hover {
    background: var(--hover);
    color: var(--text);
  }
</style>
