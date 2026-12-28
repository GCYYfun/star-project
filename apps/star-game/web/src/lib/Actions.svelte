<script lang="ts">
  import Apple from '@lucide/svelte/icons/apple';
  import ArrowRight from '@lucide/svelte/icons/arrow-right';
  import CircleCheck from '@lucide/svelte/icons/circle-check';
  import Compass from '@lucide/svelte/icons/compass';
  import Hammer from '@lucide/svelte/icons/hammer';
  import Hand from '@lucide/svelte/icons/hand';
  import Search from '@lucide/svelte/icons/search';
  import Tent from '@lucide/svelte/icons/tent';
  import PackageOpen from '@lucide/svelte/icons/package-open';
  import MapPin from '@lucide/svelte/icons/map-pin';
  import X from '@lucide/svelte/icons/x';
  import { alternative } from './resources';
  import type { Game } from './game.svelte';
  import { built, goods, materials } from './world.svelte';

  let { game }: { game: Game } = $props();
  const trip = $derived(game.link.journey);
  const guide = $derived(game.residents.find((c) => c.id === trip?.guide));
  let withdrawing = $state(false);
  async function withdraw() {
    if (!trip || withdrawing) return;
    withdrawing = true;
    try {
      if (await game.link.withdraw(trip)) game.tell('已取消探险约定。');
    } finally {
      withdrawing = false;
    }
  }
  const site = $derived(game.selectedSite);
  const pack = $derived(game.pack);
  const scene = $derived(game.world.scene);
  const project = $derived(scene?.projects[game.selection]);
  const done = $derived(project && built(project));
  const seconds = $derived(game.gatheringWait);
  const nearbySource = $derived(
    site && scene && seconds ? alternative(scene, site, game.frame.time) : undefined
  );
  const wait = $derived(game.busy || !game.link.connected);
  const near = $derived(game.world.site(game.nearest)?.name || game.world.person(game.nearest)?.name);
</script>

{#if game.selection && (site || game.selectedActor) && !game.frame.overview}
  <section aria-live="polite">
    <div class="location">
      <MapPin size={16} /><strong>{site?.name || game.selectedActor?.name}</strong>
      {#if !game.near || game.selectedActor}<span>正在前往 · {Math.round(game.remaining)} 米</span>{/if}
      <button
        aria-label="取消前往"
        class="cancel"
        onclick={() => {
          game.dismiss();
          void game.link.walk({ stop: true });
        }}
      >
        <X size={16} />
      </button>
    </div>
    {#if site && game.near && pack}
      <div class="actions">
        {#if site.material}
          <button class="gold" disabled={wait || seconds > 0} onclick={() => game.use('gather')}>
            <Hand size={16} />{seconds ? seconds + ' 秒后恢复' : '采集' + goods[site.material]}
          </button>
          {#if nearbySource}
            {@const source = nearbySource}
            <button disabled={wait} onclick={() => game.go(source.id)}>
              去{source.name}<ArrowRight size={16} />
            </button>
          {/if}
        {:else if site.discovery}
          {#if pack.found.includes(site.id)}
            <button onclick={() => (game.tab = '发现')}><CircleCheck size={16} />查看发现</button>
          {:else}
            <button class="gold" disabled={wait} onclick={() => game.use('inspect')}>
              <Search size={16} />调查
            </button>
          {/if}
        {:else if site.id === 'camp' || (site.id === 'shelter' && done)}
          <button class="gold" disabled={wait || pack.energy === 8} onclick={() => game.use('rest')}>
            <Tent size={16} />休息
          </button>
          {#if site.id === 'camp'}
            <button disabled={wait} onclick={() => game.use('supply')}>
              <PackageOpen size={16} />补给营地
            </button>
          {/if}
        {:else if project}
          {#if done}
            <button onclick={() => game.go(site.id === 'bridge' ? 'ruin' : 'camp')}>
              {site.id === 'bridge' ? '过桥去遗迹' : '回到营地'}<ArrowRight size={16} />
            </button>
          {:else}
            <button
              class="gold"
              disabled={wait}
              onclick={() => game.use(project.planned ? 'build' : 'plan')}
            >
              <Hammer size={16} />{project.planned ? '投入材料' : '发起共建'}
            </button>
            <button onclick={() => (game.tab = '共建')}>邀请同伴</button>
          {/if}
        {/if}
        {#if pack.items.berries && pack.energy < 8}
          <button disabled={wait} onclick={() => game.use('eat')}><Apple size={16} />吃野莓</button>
        {/if}
      </div>
      {#if project && !done}
        <p>
          还需要 {materials
            .filter((m) => project.need[m] > project.paid[m])
            .map((m) => goods[m] + ' × ' + (project.need[m] - project.paid[m]))
            .join(' · ')}
        </p>
      {/if}
    {/if}
  </section>
{:else if trip && !game.frame.overview}
  <section class="trip" aria-label="探险约定">
    <div class="location">
      <Compass size={17} />
      {#if trip.site}
        <button disabled={wait} onclick={() => trip?.site && game.go(trip.site)}>
          前往{trip.destination}<ArrowRight size={15} />
        </button>
      {:else}
        <span>等{guide?.name}选地点…</span>
      {/if}
      <button class="cancel" aria-label="取消探险" disabled={wait || withdrawing} onclick={withdraw}>
        <X size={16} />
      </button>
    </div>
    {#if trip.site}
      <p>
        {guide?.name}{trip.stage === 'waiting' ? '在等你，到了记得调查。' : '已选好地点，一起去看看。'}
      </p>
    {/if}
  </section>
{:else if near && !game.frame.overview}
  <button class="nearby" onclick={() => game.interact()}>
    <kbd>E</kbd>{near}<ArrowRight size={16} />
  </button>
{:else if game.frame.overview}
  <button class="nearby" onclick={() => game.map()}>返回跟随视角 <kbd>M</kbd></button>
{/if}

<style>
  section,
  .nearby {
    position: absolute;
    bottom: max(68px, 9dvh);
    left: 50%;
    transform: translateX(-50%);
    color: var(--paper);
    pointer-events: auto;
    background: var(--navy);
    border-radius: 14px;
    max-width: calc(100vw - 26px);
  }
  .nearby {
    display: flex;
    gap: 10px;
    align-items: center;
    padding: 8px 15px;
    min-height: 43px;
  }
  .nearby:hover,
  .actions button:not(.gold):hover {
    background: #1c494f;
  }
  section {
    padding: 8px 14px 10px;
    text-align: center;
    min-width: 170px;
  }
  .location,
  .actions {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 9px;
  }
  .location {
    font-size: 0.91rem;
    white-space: nowrap;
    color: var(--gold);
  }
  .location span {
    color: var(--paper);
    font-size: 0.84rem;
  }
  .trip button {
    gap: 5px;
    min-height: 33px;
  }
  .trip p {
    margin-top: 0;
  }
  .cancel {
    width: 29px;
    height: 29px;
    color: var(--paper);
  }
  .actions {
    gap: 6px;
    margin-top: 6px;
    flex-wrap: wrap;
  }
  .actions button {
    min-height: 37px;
    padding: 0 11px;
    gap: 6px;
    white-space: nowrap;
    font-size: 0.86rem;
    border-radius: 8px;
  }
  .actions button:not(.gold) {
    background: #31515a;
  }
  p {
    margin-top: 7px;
    font-size: 0.77rem;
    color: #e1ddc7;
  }
  @media (max-width: 730px) {
    section,
    .nearby {
      bottom: calc(135px + env(safe-area-inset-bottom));
    }
    section {
      width: max-content;
      max-width: 95vw;
    }
  }
  @media (max-height: 550px) {
    section,
    .nearby {
      bottom: 14px;
      max-width: 49vw;
    }
  }
</style>
