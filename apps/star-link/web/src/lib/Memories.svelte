<script lang="ts">
  import BookOpen from '@lucide/svelte/icons/book-open';
  import X from '@lucide/svelte/icons/x';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import Plus from '@lucide/svelte/icons/plus';
  import type { Session, Notebook } from '@star/contacts';

  let { session, active }: { session: Session; active: string } = $props();
  let dialog: HTMLDialogElement;
  let actor = $state('');
  let list = $state.raw<Notebook>();
  let busy = $state(false);
  let removing = $state('');
  let composing = $state(false);
  let text = $state('');
  let error = $state('');
  let generation = 0;
  const current = $derived(session.contacts.find((item) => item.id === actor));
  const writable = $derived(current?.linked || actor === 'keeper' || actor === 'assistant');
  const waiting = $derived(session.pending.includes(actor));
  const date = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric' });

  function reset() {
    generation++;
    actor = removing = text = error = '';
    list = undefined;
    composing = busy = false;
  }

  async function select(id: string) {
    reset();
    actor = id;
    busy = true;
    const attempt = generation;
    const result = await session.notes(id);
    if (attempt !== generation) return;
    busy = false;
    list = result;
    if (!result) error = session.error;
  }

  function open() {
    dialog.showModal();
    void select(active);
  }

  async function change(remove: boolean) {
    if (busy || !actor || !session.connected) return;
    const attempt = generation;
    error = '';
    busy = true;
    const applied = remove
      ? await session.forget(actor, removing)
      : await session.remember(actor, text.trim());
    if (attempt !== generation) return;
    if (applied) await select(actor);
    else {
      busy = false;
      error = session.error;
    }
  }
</script>

<button aria-label="长期记忆" title="长期记忆" onclick={open} disabled={!session.connected}>
  <BookOpen size={18} /><span>长期记忆</span>
</button>
<dialog bind:this={dialog} aria-labelledby="memories-title" onclose={reset}>
  <div class="top">
    <h2 id="memories-title">长期记忆</h2>
    <button aria-label="关闭记忆" onclick={() => dialog.close()}><X size={20} /></button>
  </div>
  <p>你可以对同伴说「请记住……」，也可以在这里补充。每位同伴只会看到你留给自己的记忆。</p>
  <div class="people" aria-label="选择同伴">
    {#each session.contacts as item}
      <button aria-pressed={item.id === actor} disabled={busy} onclick={() => select(item.id)}>
        {item.name}
      </button>
    {/each}
  </div>
  {#if list}
    <div class="tools">
      <span>{list.entries.length} / {list.capacity} 条</span>
      {#if writable && !composing}
        <button
          disabled={busy || list.entries.length >= list.capacity}
          onclick={() => {
            composing = true;
            removing = '';
          }}
        >
          <Plus size={16} />补充记忆
        </button>
      {/if}
    </div>
    {#if composing}
      <div class="compose">
        <textarea
          maxlength="1000"
          bind:value={text}
          rows="3"
          aria-label="新的记忆"
          placeholder="希望{current?.name}记住什么？"></textarea>
        <div class="actions">
          <button
            disabled={busy}
            onclick={() => {
              composing = false;
              text = '';
            }}
          >
            取消
          </button>
          <button class="confirm" disabled={busy || !text.trim()} onclick={() => change(false)}>
            保存
          </button>
        </div>
      </div>
    {/if}
    {#each list.entries as note (note.id)}
      <article>
        <div class="row">
          <div>
            <p>{note.text}</p>
            <time datetime={new Date(note.saved).toISOString()}>{date.format(note.saved)}</time>
          </div>
          <button
            title="移除记忆"
            aria-label="移除记忆"
            disabled={busy || waiting}
            onclick={() => {
              removing = note.id;
              composing = false;
            }}
          >
            <Trash2 size={16} />
          </button>
        </div>
        {#if removing === note.id}
          <p>移除后仍可查看聊天记录。接下来与{current?.name}对话时，将不再把此前的聊天记录发给模型。</p>
          <div class="actions">
            <button disabled={busy} onclick={() => (removing = '')}>取消</button>
            <button class="danger" disabled={busy || waiting} onclick={() => change(true)}>
              确认移除
            </button>
          </div>
        {/if}
      </article>
    {:else}
      {#if !composing}<p class="empty">还没有给{current?.name}留下记忆。</p>{/if}
    {/each}
    {#if waiting}<p>对方正在回信，完成后可以移除记忆。</p>{/if}
  {:else if busy}<p>读取中…</p>{/if}
  {#if error}<p role="alert">{error}</p>{/if}
</dialog>

<style>
  dialog {
    color: var(--ink);
    background: var(--paper);
    padding: 22px 26px 28px;
    border: none;
    border-radius: 18px;
    width: min(470px, 100% - 28px);
    max-width: none;
    max-height: min(75dvh, 710px);
    box-shadow: 0 12px 48px #0f35382b;
  }
  dialog::backdrop {
    background: #0e2d31a6;
  }
  .top,
  .tools,
  .row,
  .people,
  .actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .top,
  .tools {
    margin-bottom: 8px;
  }
  h2 {
    font-size: 1.24rem;
  }
  .people {
    justify-content: start;
    gap: 0;
    margin: 16px 0 7px;
    border-bottom: 1px solid var(--line);
  }
  dialog button {
    font-size: 0.9rem;
    border-radius: 7px;
    min-height: 40px;
    gap: 4px;
    padding: 0 10px;
    color: var(--focus);
  }
  .people button {
    border-radius: 0;
    min-height: 45px;
    color: var(--muted);
    border-bottom: 2px solid transparent;
  }
  .people button[aria-pressed='true'] {
    color: var(--focus);
    border-color: currentColor;
    font-weight: 600;
  }
  dialog button:hover:not(:disabled) {
    background: #e8f1e9;
  }
  .top button,
  .row button {
    margin-right: -10px;
    flex: none;
    color: var(--muted);
  }
  p,
  .tools,
  time {
    font-size: 0.85rem;
    color: var(--muted);
    line-height: 1.7;
  }
  article {
    border-bottom: 1px solid var(--line);
    padding: 12px 0;
  }
  .row {
    align-items: start;
  }
  .row p {
    color: var(--ink);
    font-size: 0.96rem;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .empty {
    text-align: center;
    padding: 30px 0;
  }
  textarea {
    width: 100%;
    resize: vertical;
    background: white;
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 10px 12px;
  }
  .actions {
    justify-content: flex-end;
    margin-top: 10px;
  }
  .danger,
  .confirm {
    color: white;
  }
  .actions .danger {
    background: #954338;
  }
  .actions .confirm {
    background: var(--focus);
  }
  .actions button:hover:not(:disabled) {
    color: var(--ink);
  }
  [role='alert'] {
    color: #954338;
    margin-top: 10px;
  }
</style>
