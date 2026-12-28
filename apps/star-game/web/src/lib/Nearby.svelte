<script lang="ts">
  import { tick } from 'svelte';
  import ArrowUp from '@lucide/svelte/icons/arrow-up';
  import MessagesSquare from '@lucide/svelte/icons/messages-square';
  import LockKeyhole from '@lucide/svelte/icons/lock-keyhole';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import X from '@lucide/svelte/icons/x';
  import type { Game } from './game.svelte';
  import type { Heard } from './encounters.svelte';
  import { clamp } from './world.svelte';

  let { game }: { game: Game } = $props();
  let text = $state('');
  let field = $state<HTMLInputElement>();
  let settings = $state('');
  let width = $state(1024);
  const channel = $derived(game.link.nearby);
  const target = $derived(game.participant);
  const offer = $derived(channel.pending);
  const other = $derived(offer && channel.actor(offer.actor_id));
  const visit = $derived(channel.view?.visit);
  const traveling = $derived(
    target && visit?.actor_id === target.actor_id && visit.state === 'travelling'
  );
  const missed = $derived(
    target && visit?.actor_id === target.actor_id && ['missed', 'cancelled'].includes(visit.state)
  );
  const pending = $derived(offer && other);
  const focused = $derived(channel.writing || !!target || !!pending);
  const declined = $derived(
    channel.conversations.some(
      (c) => c.actor_id === target?.actor_id && c.state === 'declined' && !c.incoming
    )
  );
  const recent = $derived(channel.heard.filter((line) => audible(line)));
  const balloons = $derived.by(() => {
    const lines = new Map<string, Heard>();
    for (const line of recent) lines.set(line.actor_id, line);
    const points: { left: number; top: number; line: Heard; offset: number }[] = [];
    const span = Math.min(252, width - 32);
    for (const line of [...lines.values()].sort((a, b) => b.position - a.position)) {
      const head = game.frame.heads?.find((h) => h.id === line.actor_id);
      if (!head) continue;
      const left = clamp(head.x, 16 + span / 2, width - 16 - span / 2);
      let top = head.y - (line.actor_id === channel.view?.self_actor_id ? 12 : 42);
      // A shorter second line often overlaps by just a few pixels. Stack once
      // from the other speech balloon rather than moving it by two full rows.
      for (const p of points) {
        if (Math.abs(p.left - left) < span + 8 && Math.abs(p.top - top) < 94) top = p.top - 96;
      }
      if (top < 118 || head.y - top > 160) continue;
      points.push({ left, top, line, offset: clamp(head.x - left, 12 - span / 2, span / 2 - 12) });
    }
    return points;
  });

  function audible(line: Heard) {
    if (game.frame.time >= line.expires_at) return false;
    if (line.actor_id === channel.view?.self_actor_id) return true;
    const actor = channel.actor(line.actor_id);
    return actor?.actions.includes('nearby') && actor.policy !== 'mute';
  }
  function author(id: string) {
    const person = channel.actor(id);
    return person ? channel.label(person) : '我';
  }
  async function write(actor?: string) {
    if (actor && channel.actor(actor) && actor !== game.selection) await game.go(actor);
    channel.writing = true;
    await tick();
    field?.focus();
  }
  async function say() {
    const draft = text;
    if (!draft.trim()) return;
    if ((await channel.say(draft.trim())) && draft === text) text = '';
    field?.focus();
  }
</script>

<svelte:window bind:innerWidth={width} />
<div aria-live="polite" aria-label="附近对话" role="log">
  {#each balloons as { line, left, top, offset } (line.position)}
    <button
      class="bubble"
      class:mine={line.actor_id === channel.view?.self_actor_id}
      style:left={left + 'px'}
      style:top={top + 'px'}
      style:--tail={offset + 'px'}
      aria-label={author(line.actor_id) + '说，' + line.text}
      onclick={() => write(line.actor_id)}
    >
      <span>{line.text}</span>
    </button>
  {/each}
</div>

{#if channel.error}
  <button
    class="notice"
    onclick={() => {
      channel.error = '';
      channel.refresh();
    }}
  >
    {channel.error}<X size={16} />
  </button>
{/if}
{#if focused}
  <section class="speak" aria-label="附近交谈">
    {#if offer && other}
      <div class="request">
        <p>
          {offer.incoming
            ? channel.label(other) + '想和你单独聊。'
            : '等' + channel.label(other) + '确认邀请…'}
        </p>
        <button disabled={channel.busy} onclick={() => channel.respond(offer, false)}>
          {offer.incoming ? '婉拒' : '撤回邀请'}
        </button>
        {#if offer.incoming}
          <button class="gold" disabled={channel.busy} onclick={() => channel.respond(offer, true)}>
            同意私聊
          </button>
        {/if}
      </div>
    {/if}
    <div class="row">
      <div class="who">
        <strong>{target ? channel.label(target) : '附近发言'}</strong>
        {#if target}
          <small>
            {target.appearance === 'traveler' ? '第三方 AC' : '玩家'} · {traveling
              ? '走近中'
              : missed
                ? '错过了'
                : declined
                  ? '对方婉拒了邀请'
                  : target.actions.includes('filter')
                    ? target.policy === 'mute'
                      ? '已静音'
                      : target.actions.includes('nearby')
                        ? '在附近'
                        : '距离较远'
                    : '仅可观察'}
          </small>
        {/if}
      </div>
      {#if target?.actions.includes('filter')}
        <button
          class="icon"
          aria-label="附近互动设置"
          aria-expanded={settings === target.actor_id}
          onclick={() => (settings = settings === target?.actor_id ? '' : (target?.actor_id ?? ''))}
        >
          <Ellipsis size={20} />
        </button>
      {/if}
      {#if target && !pending && !traveling}
        {#if missed || (target.actions.includes('filter') && !target.actions.includes('nearby'))}
          <button
            disabled={channel.busy}
            class="gold"
            onclick={() => target && game.go(target.actor_id)}
          >
            再走近
          </button>
        {:else if target.actions.includes('invite')}
          <button disabled={channel.busy} class="gold" onclick={() => target && channel.invite(target)}>
            <LockKeyhole size={15} />邀请单独聊
          </button>
        {/if}
      {/if}
      <button class="icon" aria-label="收起附近交谈" onclick={() => game.dismiss()}>
        <X size={19} />
      </button>
    </div>
    {#if target && settings === target.actor_id}
      <div class="controls">
        <button disabled={channel.busy} onclick={() => target && channel.filter(target, 'default')}>
          恢复接收
        </button>
        <button disabled={channel.busy} onclick={() => target && channel.filter(target, 'mute')}>
          静音发言
        </button>
        <button disabled={channel.busy} onclick={() => target && channel.filter(target, 'decline')}>
          拒收邀请
        </button>
      </div>
    {/if}
    {#if channel.writing || target?.actions.includes('filter') || pending}
      {#if recent.length}
        <div class="echoes" aria-label="刚刚听到的发言">
          {#each recent.slice(-3).reverse() as line (line.position)}
            <p><b>{author(line.actor_id)}</b>　{line.text}</p>
          {/each}
        </div>
      {/if}
      <form
        onsubmit={(e) => {
          e.preventDefault();
          void say();
        }}
      >
        <MessagesSquare size={19} />
        <input
          bind:this={field}
          bind:value={text}
          autocomplete="off"
          aria-label="附近发言"
          maxlength="240"
          placeholder="附近的人都能听到…"
        />
        <button class="gold" aria-label="发送到附近" disabled={channel.busy || !text.trim()}>
          <ArrowUp size={19} />
        </button>
      </form>
    {/if}
  </section>
{:else}
  <button class="voice" aria-label="在附近说话" onclick={() => write()}>
    <MessagesSquare size={18} />附近
    {#if recent.length}<span aria-label="刚刚有人发言"></span>{/if}
  </button>
{/if}

<style>
  .bubble {
    position: absolute;
    transform: translate(-50%, -100%);
    background: var(--paper);
    color: #18343b;
    max-width: min(252px, calc(100vw - 32px));
    text-align: left;
    font-size: 0.94rem;
    padding: 10px 15px;
    line-height: 1.45;
    border-radius: 17px;
    box-shadow: 0 3px 12px #11383c45;
  }
  .bubble.mine {
    background: #d0f5df;
  }
  .bubble:hover {
    background: #ffe4a1;
  }
  .bubble::after {
    content: '';
    position: absolute;
    width: 12px;
    height: 12px;
    left: calc(50% - 6px + var(--tail));
    bottom: -5px;
    transform: rotate(45deg);
    border-radius: 2px;
    background: inherit;
  }
  .bubble span {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    overflow: hidden;
    overflow-wrap: anywhere;
  }
  .speak,
  .voice,
  .notice {
    position: absolute;
    bottom: max(21px, env(safe-area-inset-bottom));
    left: 50%;
    transform: translateX(-50%);
    background: var(--navy);
    font-size: 0.87rem;
    border-radius: 14px;
    pointer-events: auto;
  }
  .voice,
  .notice {
    min-height: 40px;
    padding: 0 16px;
    gap: 8px;
  }
  .voice span {
    height: 7px;
    width: 7px;
    border-radius: 50%;
    background: var(--gold);
  }
  .voice :global(svg),
  strong,
  b {
    color: var(--gold);
  }
  .voice:hover,
  .speak button:hover:not(.gold) {
    background: #254950;
  }
  .notice {
    bottom: auto;
    top: 21dvh;
    max-width: 90vw;
  }
  .speak {
    width: min(432px, calc(100vw - 24px));
    background: #122e36;
    padding: 9px 12px 12px;
    box-shadow: 0 8px 28px #0f273537;
    max-height: 65dvh;
    overflow: auto;
  }
  .row,
  .request,
  form,
  .controls {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }
  .row {
    padding-left: 3px;
  }
  .who,
  .request p {
    flex: 1;
    min-width: 60px;
    overflow-wrap: anywhere;
  }
  .who small,
  .who strong {
    display: block;
  }
  .who strong {
    font-size: 0.94rem;
  }
  .who small {
    color: #d0ded8;
    font-size: 0.75rem;
  }
  .request {
    padding: 0 0 9px 2px;
    margin-bottom: 9px;
    border-bottom: 1px solid #b0d7db45;
  }
  .speak button {
    padding: 0 10px;
    min-height: 38px;
    gap: 5px;
    border-radius: 9px;
  }
  .speak button.icon {
    padding: 0;
    width: 36px;
  }
  .controls {
    justify-content: center;
  }
  .echoes {
    display: flex;
    flex-direction: column-reverse;
    line-height: 1.55;
    margin: 9px 4px 0;
    max-height: 5em;
    overflow-y: auto;
    overflow-wrap: anywhere;
    color: #e6f2e9;
    font-size: 0.81rem;
  }
  .echoes b {
    font-weight: 520;
  }
  form {
    margin-top: 10px;
    gap: 9px;
    background: #fff9e818;
    border-radius: 10px;
    padding: 4px 4px 4px 12px;
  }
  form:focus-within {
    outline: 1px solid #ffdb8694;
  }
  input {
    min-width: 0;
    flex: 1;
    background: none;
    color: var(--paper);
    border: 0;
    outline: 0;
    font: inherit;
    font-size: 1rem;
  }
  input::placeholder {
    color: #c0d3ce;
    font-size: 0.9rem;
  }
  @media (max-width: 1024px) {
    .speak {
      bottom: calc(113px + env(safe-area-inset-bottom));
    }
  }
  @media (max-width: 790px) {
    .voice {
      bottom: auto;
      right: 13px;
      left: auto;
      top: max(106px, 98px + env(safe-area-inset-top));
      transform: none;
      min-height: 37px;
      padding: 0 12px;
    }
    .speak {
      bottom: max(12px, env(safe-area-inset-bottom));
    }
  }
  @media (max-height: 525px) {
    .speak {
      bottom: max(7px, env(safe-area-inset-bottom));
      max-height: 82dvh;
    }
    .who small {
      font-size: 0.73rem;
    }
  }
</style>
