<script module lang="ts">
  export type BotAvatarDemoProps = {
    variant?: 'team' | 'roster' | 'chat';
    paused?: boolean;
    /** Optional per-seat animation seeds for repeatable examples. */
    seeds?: readonly number[];
  };
  const team = ['clover', 'flower', 'ghost', 'square'] as const;
  const roster = [
    { type: 'star', name: 'Inbox manager', state: 'default', status: 'Inbox at zero, 5 drafts parked' },
    { type: 'flower', name: 'Talent scout', state: 'default', status: '3 intros drafted in your voice' },
    { type: 'ghost', name: 'Night shift', state: 'sleeping', status: 'Back at 9:00' }
  ] as const;
  const reply =
    'They only sign annual, Dana approves, and pricing is the same thread as last quarter. I answered without waiting on you.';
  const words = reply.split(' ');
</script>

<script lang="ts">
  import { untrack } from 'svelte';
  import BotAvatar from '../BotAvatar.svelte';
  import { botAvatarPresets } from '../engines/bot-avatars/presets.js';
  import { suspended } from '../internal/environment.svelte.js';
  import Shimmer from './Shimmer.svelte';
  let { variant = 'team', paused, seeds }: BotAvatarDemoProps = $props();
  let active = $state<string | null>(null);
  let seats = $state<BotAvatar[]>([]);
  $effect(() => {
    if (variant !== 'team' || quiet()) return;
    // A change of focus repaints the whole row in one pass. The material
    // engine blends between lighting samples by rendered frames.
    void active;
    untrack(() => seats.forEach((seat) => seat?.redraw()));
  });
  let root: HTMLDivElement;
  const quiet = suspended(
    () => root,
    () => paused
  );
  let thinking = $state(true);
  let shown = $state(0);
  let line = $state<HTMLParagraphElement>();
  $effect.pre(() => {
    if (variant !== 'team') active = null;
    if (variant !== 'chat') thinking = true;
  });
  $effect(() => {
    if (variant !== 'chat' || quiet()) return;
    const next = !thinking;
    const id = setTimeout(() => (thinking = next), thinking ? 2600 : 3200);
    return () => clearTimeout(id);
  });
  $effect(() => {
    if (thinking) {
      shown = 0;
      return;
    }
    if (!line || quiet() || shown === words.length) return;
    if (!shown) {
      // Resolve the hidden spans first, then fade and sharpen each word.
      void line.offsetWidth;
      shown = 1;
      return;
    }
    const next = shown + 1;
    const id = setTimeout(() => (shown = next), 60);
    return () => clearTimeout(id);
  });
</script>

<div class="aui-avatar-demo" bind:this={root} data-still={quiet()}>
  {#if variant === 'team'}
    <div class="ex-avatars-team">
      {#each team as type, i}
        <button
          class="ex-avatars-seat"
          type="button"
          onpointerenter={() => (active = type)}
          onpointerleave={(event) => {
            const next = event.relatedTarget;
            // Moving between neighbours is one handoff, with no idle pose
            // or extra lighting sample between the two focus states.
            if (next instanceof Element && root.contains(next) && next.closest('.ex-avatars-seat'))
              return;
            if (active === type) active = null;
          }}
          onfocus={() => (active = type)}
          onblur={() => (active = null)}
          onclick={() => (active = type)}
        >
          <BotAvatar
            bind:this={seats[i]}
            {type}
            seed={seeds?.[i]}
            size={96}
            shading="plastic"
            paused={quiet()}
            color={type === 'square' ? botAvatarPresets.puddle.color : undefined}
            state={active === type ? 'working' : 'default'}
          />
          <span class="ex-avatars-name">{botAvatarPresets[type].label}</span>
        </button>
      {/each}
    </div>
  {:else if variant === 'roster'}
    <div class="mock-bots" role="group" aria-label="Agents">
      <div class="mock-bots-head">Bots</div>
      {#each roster as bot, i}
        <div class="mock-bots-row">
          <BotAvatar
            type={bot.type}
            state={bot.state}
            size={36}
            seed={seeds?.[i]}
            shading="plastic"
            paused={quiet()}
          />
          <span class="mock-bots-text">
            <span class="mock-bots-name">{bot.name}</span>
            <span class="mock-bots-status">{bot.status}</span>
          </span>
        </div>
      {/each}
    </div>
  {:else}
    <div class="mock-thread" role="group" aria-label="Chat">
      <div class="mock-thread-user">Can you summarise the thread with Acme?</div>
      <div class="mock-thread-bot">
        <BotAvatar
          type="flower"
          size={32}
          seed={seeds?.[0]}
          state={thinking ? 'working' : 'default'}
          shading="plastic"
          paused={quiet()}
        />
        <div class="mock-thread-body">
          <p class="mock-thread-reply mock-thread-ghost" aria-hidden="true">{reply}</p>
          <div class="mock-thread-live">
            {#if thinking}
              <Shimmer text="Thinking…" paused={quiet()} />
            {:else}
              <p class="mock-thread-reply" bind:this={line}>
                {#each words as word, i}<span class={['t-stream-w', { 'is-in': i < shown }]}>
                    {word}{i + 1 < words.length ? ' ' : ''}
                  </span>{/each}
              </p>
            {/if}
          </div>
        </div>
      </div>
    </div>
  {/if}
</div>

<style>
  /* From sites/home/public/assets/examples.css. Scope shared design tokens
     to the example so they do not change an application's theme. */
  .aui-avatar-demo {
    --c-mock-bg: #1d1d1d;
    --c-mock-border: rgba(44, 47, 54, 0.52);
    --c-mock-placeholder: #4e4e4e;
    --c-mock-chip-bg: rgba(255, 255, 255, 0.04);
    --c-mock-text: #c0c0c0;
    --c-mock-text-strong: white;
    --text-muted: rgba(202, 202, 202, 0.7);
    --stream-fade: 350ms;
    --stream-blur: 1px;
    --stream-ease: cubic-bezier(0.22, 1, 0.36, 1);
    width: 100%;
    font-family: Inter, var(--font-sans, sans-serif);
    display: flex;
    justify-content: center;
  }
  .aui-avatar-demo * {
    box-sizing: border-box;
  }
  .ex-avatars-seat {
    border: none;
    padding: 0;
    margin: 0;
    background: none;
    font: inherit;
    color: inherit;
  }
  .aui-avatar-demo[data-still='true'] .t-stream-w {
    transition: none;
  }
  .ex-avatars-team {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 30px 18px;
    width: 100%;
  }
  .ex-avatars-seat {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 15px;
    width: 126px;
    cursor: default;
  }
  .ex-avatars-name {
    font-size: 12px;
    line-height: 14px;
    color: #767676;
  }

  .mock-bots {
    width: 100%;
    max-width: 300px;
    border-radius: 16px;
    background: var(--c-mock-bg);
    box-shadow: inset 0 0 0 1px var(--c-mock-border);
    padding: 8px;
    display: flex;
    flex-direction: column;
  }
  .mock-bots-head {
    font-size: 12px;
    font-weight: 500;
    line-height: 16px;
    color: var(--c-mock-placeholder);
    padding: 6px 10px 8px;
  }
  .mock-bots-row {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 10px;
    border-radius: 10px;
  }
  .mock-bots-row:hover {
    background: var(--c-mock-chip-bg);
  }
  .mock-bots-text {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }
  .mock-bots-name {
    font-size: 13px;
    font-weight: 500;
    line-height: 16px;
    color: var(--c-mock-text-strong);
  }
  .mock-bots-status {
    font-size: 12px;
    line-height: 15px;
    /* the site's secondary text, so a status reads as secondary here too */
    color: var(--text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .mock-thread {
    width: 100%;
    max-width: 340px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .mock-thread-user {
    align-self: flex-end;
    max-width: 82%;
    padding: 9px 13px;
    border-radius: 16px 16px 4px 16px;
    background: var(--c-mock-chip-bg);
    box-shadow: inset 0 0 0 1px var(--c-mock-border);
    font-size: 13px;
    line-height: 18px;
    color: var(--c-mock-text-strong);
  }
  .mock-thread-bot {
    display: flex;
    align-items: flex-start;
    gap: 10px;
  }
  /* The body is the answer's size at all times: a hidden copy of the reply
   sets it, and what is actually showing — the shimmer or the streaming
   text — sits on top. Nothing above it moves when the state changes. */
  .mock-thread-body {
    position: relative;
    min-height: 32px;
    padding-top: 1px;
  }
  .mock-thread-ghost {
    visibility: hidden;
  }
  .mock-thread-live {
    position: absolute;
    inset: 1px 0 0;
    display: flex;
    align-items: flex-start;
  }
  .mock-thread-body :global(.t-shimmer) {
    font-size: 13px;
    line-height: 18px;
  }
  .mock-thread-reply {
    margin: 0;
    font-size: 13px;
    line-height: 18px;
    color: var(--c-mock-text);
  }
  .t-stream-w {
    opacity: 0;
    filter: blur(var(--stream-blur));
    transition:
      opacity var(--stream-fade) var(--stream-ease),
      filter var(--stream-fade) var(--stream-ease);
  }
  .t-stream-w.is-in {
    opacity: 1;
    filter: blur(0);
  }

  @media (prefers-reduced-motion: reduce) {
    .t-stream-w {
      transition: none !important;
      filter: none !important;
      opacity: 1 !important;
    }
  }
</style>
