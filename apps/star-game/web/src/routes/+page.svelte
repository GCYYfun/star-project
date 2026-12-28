<script lang="ts">
  import { onMount } from 'svelte';
  import Flame from '@lucide/svelte/icons/flame';
  import { Game } from '$lib/game.svelte';
  import Entry from '$lib/Entry.svelte';
  import Hud from '$lib/Hud.svelte';
  import Journal from '$lib/Journal.svelte';
  import Conversation from '$lib/Conversation.svelte';
  import DirectChat from '@star/contacts/DirectChat.svelte';
  import './lettering.css';
  import './scene.css';

  const game = new Game();
  let canvas: HTMLCanvasElement;
  let drafts = $state<Record<string, string>>({ keeper: '', ferryman: '' });
  let watching = $state(false);
  const lanterns = $derived(
    game.world.snapshot?.lanterns.filter((l) => game.frame.time - l.at < 45000).length ?? 0
  );

  onMount(() => {
    void game.start(canvas);
    return () => game.close();
  });
  $effect(() => {
    game.world.clock.connect(game.link.connected);
  });
  let lastBody = '';
  $effect(() => {
    const participant = game.participant;
    if (participant) {
      lastBody = participant.actor_id;
      return;
    }
    if (lastBody && game.selection === lastBody && game.link.nearby.view) {
      game.selection = '';
      game.link.nearby.writing = false;
      game.tell('对方已离开星港。');
    }
    lastBody = '';
  });
  function key(event: KeyboardEvent) {
    if (event.key === 'Escape' && !game.tab && !event.isComposing) game.dismiss();
  }
  async function watch() {
    watching = true;
    try {
      await game.link.watch();
    } finally {
      watching = false;
    }
  }
</script>

<svelte:head>
  <link rel="icon" href="/game/compass.svg" />
  <title>潮生岛 · Star Game</title>
  <meta name="description" content="在潮生岛和守塔人、摆渡人一起生活，修建通往北岸的栈桥。" />
</svelte:head>
<svelte:window onkeydown={key} />

<main>
  <canvas bind:this={canvas} aria-label="潮生岛 3D 世界"></canvas>
  {#if game.renderError}
    <div class="error">
      <h1>无法显示 3D 场景</h1>
      <p>请开启硬件加速，使用支持 WebGL 2 的浏览器重新打开。</p>
      <a href="/" data-sveltekit-reload>返回 Star Link</a>
    </div>
  {:else if !game.link.name || !game.rendered}
    <Entry {game} />
  {:else}
    {#if !game.link.connected}<div class="offline" role="status">正在重新连接星港…</div>{/if}
    {#if lanterns}
      <span class="lanterns" class:talking={!!game.chat} role="status" aria-label={lanterns + ' 盏河灯'}>
        <Flame size={16} />{lanterns} 盏河灯
      </span>
    {/if}
    {#if game.link.direct.current}
      <DirectChat inbox={game.link.direct} close={() => game.dismiss()} />
    {:else if game.contact}
      <Conversation
        session={game.link}
        contact={game.contact}
        dismiss={() => game.dismiss()}
        travel={(site) => {
          game.dismiss();
          void game.go(site);
        }}
        {watch}
        {watching}
        bind:draft={drafts[game.chat]}
      />
    {:else}
      <Hud {game} />
      {#if game.tab}<Journal {game} />{/if}
    {/if}
  {/if}
</main>
