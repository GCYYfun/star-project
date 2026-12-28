<script lang="ts">
  import ArrowRight from '@lucide/svelte/icons/arrow-right';
  import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right';
  import Feather from '@lucide/svelte/icons/feather';
  import LoaderCircle from '@lucide/svelte/icons/loader-circle';
  import type { Game } from './game.svelte';
  import Mark from './Mark.svelte';
  let { game }: { game: Game } = $props();
  let name = $state('');
  const ready = $derived(game.rendered && game.link.connected && !game.joining);
</script>

<div class="entry">
  <div class="mast"><Mark size={34} /><span>STAR GAME</span></div>
  <a class="exit" href="/" data-sveltekit-reload aria-label="Star Link">
    Star Link <ArrowUpRight size={17} />
  </a>
  <section aria-label="进入星港">
    <h1>潮生岛</h1>
    <div class="rule"><span></span>星港 · 东三号码头<span></span></div>
    <p>
      {game.link.ac ? '和岛上的旅人打个招呼。' : '去岛上认识守塔人和摆渡人。'}<br
      />一起修好栈桥，看看北岸藏着什么。
    </p>
    <form
      onsubmit={(e) => {
        e.preventDefault();
        if (name.trim()) void game.join(name);
      }}
    >
      <label>
        <Feather size={19} /><input
          aria-label="昵称"
          autocomplete="nickname"
          maxlength="12"
          placeholder="你的名字"
          bind:value={name}
        />
      </label>
      <button class="gold" aria-label="进入星港" disabled={!ready || !name.trim()}>
        进入星港 <ArrowRight size={18} />
      </button>
    </form>
    <div class="foot">
      {#if game.link.error}<span role="alert">{game.link.error}</span>
      {:else if !ready}<span role="status">
          <LoaderCircle size={16} />{game.joining ? '正在登岛…' : '正在连接星港…'}
        </span>
      {:else}<button
          class="guest"
          onclick={() => game.join('旅人' + Math.floor(1000 + Math.random() * 9000))}
        >
          游客进入
        </button>{/if}
    </div>
  </section>
</div>

<style>
  .entry {
    position: absolute;
    inset: 0;
    pointer-events: none;
    background:
      linear-gradient(90deg, #0b2735c9, #102c3d7d 30%, transparent 68%),
      linear-gradient(0deg, #112d3944, transparent 32%);
  }
  .entry :is(button, input, a, form) {
    pointer-events: auto;
  }
  .mast,
  .exit {
    position: absolute;
    top: max(32px, env(safe-area-inset-top));
    display: flex;
    align-items: center;
    gap: 11px;
    height: 40px;
  }
  .mast {
    left: 5vw;
    color: #ffe5a1;
  }
  .mast span {
    font:
      650 0.86rem/1 Georgia,
      serif;
    letter-spacing: 0.24em;
    color: var(--paper);
  }
  .exit {
    right: 4vw;
    font-size: 0.91rem;
    gap: 6px;
    color: #fffbe7;
    text-shadow: 0 2px 5px #112b3d;
    padding: 0 10px;
  }
  .exit:hover,
  .guest:hover {
    color: var(--gold);
  }
  section {
    position: absolute;
    left: 8.2vw;
    top: 50%;
    transform: translateY(-45%);
    width: min(406px, 41vw);
  }
  h1 {
    font:
      400 clamp(4.3rem, 8.1vw, 6rem)/1.17 'Ma Shan Zheng',
      serif;
    letter-spacing: 0.055em;
    color: #fff5dc;
    margin: 0 0 6px -0.065em;
    text-shadow: 0 6px 24px #102c3352;
  }
  .rule {
    display: flex;
    gap: 16px;
    align-items: center;
    font-weight: 600;
    color: #ffe4a1;
    font-size: 0.88rem;
    letter-spacing: 0.22em;
    width: min(293px, 85%);
  }
  .rule span {
    height: 1px;
    background: #ffdf9680;
    flex: 1;
  }
  .rule span:first-child {
    max-width: 31px;
  }
  p {
    margin: 26px 0 34px;
    line-height: 1.9;
    font-size: 1.04rem;
    text-shadow: 0 1px 6px #112e3b90;
  }
  form {
    display: flex;
    gap: 10px;
    width: 100%;
  }
  label {
    flex: 1;
    min-width: 0;
    display: flex;
    gap: 10px;
    align-items: center;
    border: 1px solid #fbf0ce85;
    background: #0e2b35af;
    border-radius: 8px;
    padding: 0 15px;
    color: #e7ce94;
  }
  label:focus-within {
    border-color: var(--gold);
  }
  input {
    background: none;
    border: 0;
    font: inherit;
    outline: none;
    width: 100%;
    min-width: 0;
    height: 49px;
    color: white;
    caret-color: var(--gold);
    font-size: 1rem;
  }
  input::placeholder {
    color: #e9ecde;
  }
  form button {
    min-width: 132px;
    padding: 0 18px;
    gap: 12px;
    min-height: 50px;
  }
  .foot {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 54px;
    margin-top: 4px;
  }
  .foot span,
  .guest {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 0.91rem;
    font-weight: 500;
  }
  .guest {
    min-height: 43px;
    text-decoration: underline;
    text-decoration-color: #f2e2b280;
    padding: 0;
  }
  .foot :global(svg) {
    animation: rotate 1.2s linear infinite;
  }
  @keyframes rotate {
    to {
      transform: rotate(360deg);
    }
  }
  @media (max-width: 720px), (max-aspect-ratio: 4/5) {
    .entry {
      background: linear-gradient(180deg, #0e3b5553, transparent 21% 37%, #0e2c3ad4 77%, #0d2836f2);
    }
    section {
      left: 7vw;
      width: 86vw;
      top: auto;
      bottom: max(3.7dvh, env(safe-area-inset-bottom));
      transform: none;
    }
    h1 {
      font-size: 4.55rem;
    }
    p {
      font-size: 0.96rem;
      margin: 18px 0 23px;
    }
    .mast,
    .exit {
      top: max(14px, env(safe-area-inset-top));
    }
    .mast {
      left: 6vw;
    }
    form button {
      min-width: 113px;
      padding: 0 12px;
      gap: 8px;
    }
    label {
      padding: 0 10px;
    }
  }
  @media (max-height: 520px) and (orientation: landscape) {
    section {
      left: 6vw;
      top: 55%;
      bottom: auto;
      width: min(380px, 65vw);
      transform: translateY(-43%);
    }
    h1 {
      font-size: 3.85rem;
    }
    p {
      display: none;
    }
    .rule {
      margin-bottom: 17px;
    }
    .mast,
    .exit {
      top: 8px;
    }
    .entry {
      background: linear-gradient(90deg, #142f39d1, transparent 88%);
    }
  }
</style>
