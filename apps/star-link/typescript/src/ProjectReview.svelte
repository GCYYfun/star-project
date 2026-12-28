<script lang="ts">
  import type { Session, Proposal } from './session.svelte';
  let { session, offer }: { session: Session; offer: Proposal } = $props();
  let busy = $state(false);
  const pending = $derived(offer.status === 'pending');
  const date = new Intl.DateTimeFormat('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
  async function answer(accept: boolean) {
    if (busy || !session.connected) return;
    busy = true;
    try {
      await session.review(offer, accept);
    } finally {
      busy = false;
    }
  }
</script>

<section class="review" aria-label="共建提议">
  <div><strong>{offer.name}</strong> <span>{pending ? '待答复' : '已同意 · 等待开工'}</span></div>
  <p>需要 {offer.materials}。{pending ? '由同伴筹备，不扣你的物资。' : '开工前可以撤回。'}</p>
  <div>
    {#if pending}
      <button class="agree" disabled={busy || !session.connected} onclick={() => answer(true)}>
        同意共建
      </button>
    {/if}
    <button disabled={busy || !session.connected} onclick={() => answer(false)}>
      {pending ? '暂不参与' : '撤回同意'}
    </button>
    <small>{date.format(offer.expires)} 前有效</small>
  </div>
</section>

<style>
  .review {
    --accent: var(--gold, #14594d);
    max-width: 430px;
    border-inline-start: 3px solid var(--accent);
    padding: 4px 0 4px 12px;
    margin: 8px 0 0;
    line-height: 1.5;
    font-size: 0.85rem;
    text-wrap: pretty;
  }
  div {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 7px;
  }
  strong {
    font-size: 0.96rem;
  }
  span,
  small {
    font-size: 0.78rem;
  }
  small {
    color: inherit;
    opacity: 0.85;
  }
  span {
    color: var(--accent);
  }
  p {
    margin: 6px 0 10px;
  }
  button {
    background: transparent;
    color: var(--accent);
    border-radius: 8px;
    min-height: 36px;
    padding: 6px 11px;
    font-weight: 550;
  }
  button.agree {
    background: var(--accent);
    color: var(--review-text, white);
  }
  button:hover:not(:disabled) {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
</style>
