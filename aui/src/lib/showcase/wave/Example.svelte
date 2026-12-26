<script lang="ts">
  import { onDestroy, onMount, untrack } from 'svelte';
  import BorderBeam from '../../BorderBeam.svelte';
  import DistortionWave from '../../DistortionWave.svelte';
  import type { DistortionWaveDemoProps } from './DistortionWaveDemo.svelte';
  import Badge from './Badge.svelte';
  import Swap from './Swap.svelte';
  import check from './assets/check.svg';
  import pageText from './assets/page-text.svg';
  import spinner from './assets/spinner.svg';
  import { corner, docs, features, reviewRows, styleFor } from './views.js';

  let {
    type = 'vertical',
    paused = false,
    autoPlay,
    lean = false,
    palette,
    scale,
    onView
  }: DistortionWaveDemoProps = $props();
  const send = $derived(type === 'vertical');
  const toast = $derived(type === 'horizontal');
  const doc = $derived(type === 'diagonal');
  const playing = $derived((autoPlay ?? toast) && !paused);
  const look = $derived(styleFor(type, lean));
  const color = $derived(palette ?? (doc ? 'mono' : toast ? 'green' : undefined));
  let api: DistortionWave;
  let button = $state<HTMLButtonElement>();
  let token = $state<HTMLSpanElement>();
  let sent = $state(false);
  let done = $state(false);
  let busy = $state(false);
  let lit = $state(false);
  let gulp = $state(false);
  let version = $state(0);
  // Seed the hidden arrival row at mount so the first click in the same
  // minute reuses the warmed picture. Never cache server locale in the client.
  const clockTime = () => new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  let sentAt = $state('12:00 AM');
  onMount(() => {
    if (send) sentAt = clockTime();
  });
  let running = false,
    landed = false;
  const dip = $derived(sent && !done);
  const timers = new Set<ReturnType<typeof setTimeout>>();
  function later(seconds: number, fn: () => void) {
    const id = setTimeout(() => {
      timers.delete(id);
      fn();
    }, seconds * 1000);
    timers.add(id);
  }
  function clear() {
    for (const id of timers) clearTimeout(id);
    timers.clear();
  }
  onDestroy(clear);

  function start() {
    if (running) return;
    clear();
    running = true;
    landed = false;
    const { travel, anticipation } = look;
    if (send) {
      sentAt = clockTime();
      sent = true;
      if (paused) {
        done = true;
        return;
      }
      lit = gulp = true;
      later(anticipation, () => (gulp = false));
      later(anticipation + travel * 0.18, () => (done = true));
      later(anticipation + travel * 0.8, () => (lit = false));
      return;
    }
    if (paused) {
      sent = done = true;
      return;
    }
    busy = true;
    // Capture the DOM before the transition. The live badge is sampled
    // on each frame, independently of the two static layers.
    later(toast ? 0.4 : 0.45, () => void api.prepare());
    later(type === 'center' ? 1.2 : 1, () => {
      sent = true;
      if (doc) {
        busy = false;
        return;
      }
      later(anticipation + travel * 0.03, () => {
        done = true;
        busy = false;
      });
    });
  }
  function reset() {
    clear();
    running = landed = false;
    api.reset();
    sent = done = busy = lit = gulp = false;
    version++;
    if (!playing) return;
    if (toast) start();
    else later(doc ? 2 : 0.9, start);
  }
  function finish(revealed: boolean) {
    if (!revealed || !running) return;
    landed = true;
    if (doc) later(0, reset);
    else if (!paused) later(toast ? 1 : 2, reset);
  }
  function press() {
    if (!running) start();
    // The static Done label is already actionable during the 150 ms
    // reduced-motion crossfade, before the controller calls finish().
    else if (landed || paused) reset();
  }
  $effect(() => {
    const looping = playing,
      still = paused;
    untrack(() => {
      if (still && running) {
        // Keep a stable interactive surface for reduced motion. A user
        // action can still show the finished view, with no processing delay.
        reset();
      } else if (looping && !running) {
        clear();
        if (toast) start();
        else later(0.9, start);
      } else if (!looping && !running) clear();
    });
  });
</script>

{#snippet review(after: boolean)}
  <div class="aui-wc-view aui-wc-view--send">
    <div class="aui-wc-review-head">
      <Badge kind="send" size={48} {done} quiet={paused} />
      <div class="aui-wc-amount">
        <span class="aui-wc-recipient">
          <span>{after ? 'Sent to' : 'Sending to'}</span>
          <span class="aui-wc-name">Maya Chen</span>
        </span>
        <span class="aui-wc-sum">$1,250.00</span>
      </div>
    </div>
    <div class="aui-wc-body">
      <div class="aui-wc-box">
        {#each reviewRows as [label, value], i}
          <div>
            {#if i > 0}<span class="aui-wc-divider"></span>{/if}
            <div class="aui-wc-row">
              <span class="aui-wc-label">{after && i === 1 ? 'Arrived' : label}</span>
              <span class="aui-wc-value">{after && i === 1 ? sentAt : value}</span>
            </div>
          </div>
        {/each}
      </div>
      <span class="aui-wc-cta-space"></span>
    </div>
  </div>
{/snippet}

{#snippet credits(after: boolean)}
  <div class="aui-wc-view aui-wc-view--credits">
    <div class="aui-wc-credits-head">
      <div class="aui-wc-credits-title">
        {#if after}<Badge kind="credits" size={46} {done} {dip} quiet={paused} />
        {:else}<Badge kind="credits" size={46} {done} {dip} quiet={paused} bind:element={token} />{/if}
        <span class="aui-wc-title">{after ? 'Credits added' : 'Add credits'}</span>
      </div>
      <span class="aui-wc-subtitle">
        Current balance: {#if after}$85.73{:else}$65.73{/if}
      </span>
    </div>
    <div class="aui-wc-body">
      <div class="aui-wc-box">
        {#each features as text}
          <div>
            <div class="aui-wc-feature">
              <img src={check} width="20" height="20" alt="" />
              <span class="aui-wc-feature-text">{text}</span>
            </div>
            <span class="aui-wc-divider"></span>
          </div>
        {/each}
      </div>
      <span class="aui-wc-cta-space"></span>
    </div>
  </div>
{/snippet}

{#snippet notice(after: boolean)}
  <div class="aui-wc-toast-view">
    {#if after}<Badge kind="toast" size={40} {done} {dip} quiet={paused} />
    {:else}<Badge kind="toast" size={40} {done} {dip} quiet={paused} bind:element={token} />{/if}
    <div class="aui-wc-toast-copy">
      <span class="aui-wc-toast-title">{after ? 'Sent' : 'Sending'} 11.054 USDC</span>
      <span class="aui-wc-toast-meta">To HTjz…sUjs</span>
    </div>
    {#if after}<button
        type="button"
        class="aui-wc-view-button"
        onclick={() => {
          onView?.();
          reset();
        }}
      >
        View
      </button>
    {:else}<span class="aui-wc-toast-slot"></span>{/if}
  </div>
{/snippet}

{#snippet documentCard(draft: (typeof docs)[number])}
  <div class="aui-wc-view aui-wc-view--doc">
    <div class="aui-wc-doc-head">
      <span class="aui-wc-doc-icon"><img src={pageText} width="24" height="24" alt="" /></span>
      <div class="aui-wc-doc-titles">
        <span class="aui-wc-doc-name">Investor update</span>
        <span class="aui-wc-doc-meta">Draft · Edited 2 min ago</span>
      </div>
    </div>
    <span class="aui-wc-doc-heading">{draft.heading}</span>
    <div class="aui-wc-doc-body">
      <p>{draft.body[0]}</p>
      <p>{draft.body[1]}</p>
    </div>
    <span class="aui-wc-cta-space"></span>
  </div>
{/snippet}

{#snippet view(after: boolean)}
  {#if send}{@render review(after)}
  {:else if toast}{@render notice(after)}
  {:else if doc}{@render documentCard(docs[(version + Number(after)) % docs.length])}
  {:else}{@render credits(after)}{/if}
{/snippet}

<DistortionWave
  bind:this={api}
  class={toast ? 'aui-wc-toast' : 'aui-wc-card'}
  role={toast ? 'status' : undefined}
  type={look.kind}
  palette={color}
  {scale}
  waveStyle={look.style}
  revealed={sent}
  source={doc ? corner : send ? button : token}
  onFinish={finish}
  reducedMotion={paused ? 'always' : 'never'}
>
  {@render view(false)}
  {#snippet revealedContent()}{@render view(true)}{/snippet}
  {#snippet overlay()}
    <span class="aui-wc-hairline" aria-hidden="true"></span>
    {#if toast}
      <span class={['aui-wc-toast-progress', { 'is-done': sent }]} aria-hidden="true">
        <img class="aui-dw-spinner" src={spinner} width="20" height="20" alt="" />
      </span>
    {:else if send}
      <div class={['aui-wc-action', { 'is-gulp': gulp }]} style:--wc-gulp={look.anticipation + 's'}>
        <BorderBeam
          size="pulse-outside"
          theme="dark"
          active={lit}
          borderRadius={24}
          {paused}
          style="width:100%;height:100%"
        >
          <BorderBeam
            size="md"
            theme="light"
            duration={1.6}
            active={lit}
            borderRadius={24}
            {paused}
            style="width:100%;height:100%"
          >
            <button bind:this={button} type="button" class="aui-wc-cta" onclick={press}>
              {#key done ? true : version}
                <span class={['aui-dw-button-title', { 'is-swapped': done }]}>
                  {done ? 'Done' : 'Confirm'}
                </span>
              {/key}
            </button>
          </BorderBeam>
        </BorderBeam>
      </div>
    {:else}
      <div class="aui-wc-action">
        <button type="button" class={['aui-wc-cta', { 'is-busy': busy }]} onclick={press}>
          {#key doc ? 0 : version}
            <Swap
              text={doc
                ? busy
                  ? 'Rewriting...'
                  : 'Rewrite'
                : busy
                  ? 'Processing...'
                  : done
                    ? 'Done'
                    : 'Buy $20 tokens'}
              quiet={paused}
            />
          {/key}
        </button>
      </div>
    {/if}
  {/snippet}
</DistortionWave>
