<script lang="ts">
  import { onMount } from 'svelte';
  import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right';
  import Hammer from '@lucide/svelte/icons/hammer';
  import Check from '@lucide/svelte/icons/check';
  import Navigation from '@lucide/svelte/icons/navigation';
  import X from '@lucide/svelte/icons/x';
  import Users from '@lucide/svelte/icons/users';
  import Star from '@lucide/svelte/icons/star';
  import Landmark from '@lucide/svelte/icons/landmark';
  import TreePine from '@lucide/svelte/icons/tree-pine';
  import Ship from '@lucide/svelte/icons/ship';
  import { secondsUntilReady } from './resources';
  import type { Game, Tab } from './game.svelte';
  import { built, goods, materials } from './world.svelte';
  let { game }: { game: Game } = $props();
  let panel: HTMLDialogElement;
  let inviting = $state('');
  const tabs: Tab[] = $derived(
    game.link.ac?.residents === false
      ? ['地点', '共建', '居民', '发现']
      : ['地点', '共建', '居民', '船讯', '发现']
  );
  const scene = $derived(game.world.scene);
  const harbor = $derived(game.world.snapshot);
  const movements = {
    lit: '守塔人点亮灯塔',
    arrival: '星渡号靠岸 · 东三号码头',
    delay: '渡船延迟靠岸',
    dusk: '新航次开始'
  };
  const sources: Record<string, string> = {
    model: '模型选择',
    urgent: '紧急职责',
    single: '唯一可选',
    cooldown: '策略 · 冷却中',
    budget: '策略 · 预算已用完',
    uncertain: '策略 · 置信度低',
    unavailable: '策略 · 模型不可用',
    policy: '本地策略'
  };
  const status: Record<string, string> = {
    completed: '已完成',
    failed: '失败',
    cancelled: '已取消',
    rejected: '未获准',
    unknown: '未确认',
    expired: '回执过期'
  };
  const clock = new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  });
  onMount(() => panel.showModal());
  $effect(() => {
    if (game.tab === '居民') for (const person of game.residents) void game.link.refreshPlans(person.id);
  });
  function close() {
    game.tab = undefined;
  }
  async function invite(id: string, site: string) {
    inviting = id;
    try {
      if (await game.link.cooperate(id, site)) {
        game.tell('同伴接受了邀请，离岛后可以在 Star Link 查看进展。');
      }
    } finally {
      inviting = '';
    }
  }
</script>

<dialog bind:this={panel} aria-label="航海旅记" oncancel={close} onclose={close}>
  <header>
    <h2>航海旅记</h2>
    <button class="close" aria-label="收起旅记" onclick={close}><X size={21} /></button>
  </header>
  <nav>
    {#each tabs as tab}<button class:current={tab === game.tab} onclick={() => (game.tab = tab)}>
        {tab}
      </button>{/each}
  </nav>
  <div class="pages">
    {#if game.tab === '地点' && scene}
      <p>选择地点自动前往。靠近后按 E 或点屏幕下方的按钮。</p>
      {#each scene.sites as site}
        {@const seconds = secondsUntilReady(scene, site.id, game.frame.time)}
        {@const Icon = site.blueprint ? Hammer : site.discovery ? Landmark : TreePine}
        <button class="row" disabled={game.busy || !game.active} onclick={() => game.go(site.id)}>
          <Icon size={19} /><strong>{site.name}</strong>
          <small>
            {site.material
              ? goods[site.material] + (seconds ? ' · ' + seconds + ' 秒后恢复' : '')
              : site.discovery
                ? game.pack?.found.includes(site.id)
                  ? '已发现'
                  : '调查'
                : site.blueprint
                  ? '共建'
                  : '休息 · 补给'}
          </small>
          <Navigation size={16} />
        </button>
      {/each}
    {:else if game.tab === '共建' && scene}
      <p>到地块发起共建，或在对话中勾选「接收共建邀请」。同伴会在 Star Link 告诉你进展。</p>
      {#each Object.values(scene.projects) as p}
        <article>
          <button class="row" disabled={game.busy || !game.active} onclick={() => game.go(p.site)}>
            <Hammer size={19} /><strong>{game.world.site(p.site)?.name}</strong>
            <small>
              {built(p)
                ? '已完工'
                : p.planned
                  ? '施工中'
                  : p.site === 'beacon' && !built(scene.projects.bridge)
                    ? '先修栈桥'
                    : '可发起'}
            </small><Navigation size={17} />
          </button>
          <p>
            {p.site === 'bridge'
              ? '通往北岸的潮汐遗迹'
              : p.site === 'shelter'
                ? '在东岸恢复全部体力'
                : '用遗迹里的晶石点亮北岸'}
          </p>
          <div class="cost">
            {#each materials.filter((k) => p.need[k]) as id}
              <span>{goods[id]} {p.paid[id]} / {p.need[id]}</span>
            {/each}
          </div>
          {#if p.planned && !built(p)}
            <div class="invitations">
              {#each game.residents as person}
                {@const asked = game.link.commitments.some(
                  (c) => c.site === p.site && c.contact === person.id
                )}
                <button
                  disabled={!!inviting || asked}
                  onclick={() => (person.linked ? invite(person.id, p.site) : game.go(person.id))}
                >
                  {#if asked}<Check size={15} />{:else}<Users size={15} />{/if}
                  {asked ? '已约好 · ' : person.linked ? '邀请' : '去结识'}{person.name}
                </button>
              {/each}
            </div>
          {/if}
        </article>
      {/each}
      {#if game.link.error}<p role="alert">{game.link.error}</p>{/if}
      {#if game.hint}<p role="status">{game.hint}</p>{/if}
    {:else if game.tab === '居民'}
      {#each game.link.nearby.others as person (person.actor_id)}
        <article>
          <button
            class="row"
            disabled={game.busy || !game.active || !person.actions.includes('approach')}
            onclick={() => game.go(person.actor_id)}
          >
            <Users size={18} /><strong>{game.link.nearby.label(person)}</strong>
            <small>{person.appearance === 'traveler' ? '第三方 AC' : '玩家'}</small><ArrowUpRight
              size={17}
            />
          </button>
          <p>{person.actions.includes('filter') ? '走近可以在附近交谈。' : '当前只能观察。'}</p>
        </article>
      {:else}
        {#if !game.residents.length}<p>暂时没有其他人在岛上。</p>{/if}
      {/each}
      {#each game.residents as person}
        <article>
          <button class="row" disabled={game.busy || !game.active} onclick={() => game.go(person.id)}>
            <Users size={18} /><strong>{person.name}</strong><small>去见面</small><ArrowUpRight
              size={17}
            />
          </button>
          <p>{person.bio}</p>
          {#each game.link.decisions[person.id] ?? [] as turn}
            {@const plan = game.link.forecasts[person.id]?.find((item) => item.time === turn.time)}
            <details>
              <summary>
                {turn.action}<small>
                  {sources[turn.source] ?? turn.source} · {status[turn.status] ?? turn.status}
                </small>
              </summary>
              <p>
                {clock.format(turn.time)} · {turn.goal}{turn.confidence !== null
                  ? ' · 置信度 ' + turn.confidence.toFixed(2)
                  : ''}
              </p>
              {#if plan}
                <div class="forecast">
                  <p>
                    <strong>{plan.continued ? '继续推进' : '当时目标'}</strong>　{plan.goal}{plan.total >
                    1
                      ? ' · ' + plan.done + ' / ' + plan.total
                      : ''}
                  </p>
                  {#if plan.following.length}
                    <p>当时预计{plan.following.join(' → ')}</p>
                  {/if}
                </div>
              {/if}
              <p>当时可选的行动包括{turn.alternatives.join('、')}。</p>
              {#if turn.result && turn.result !== 'ok'}<p>{turn.result}</p>{/if}
            </details>
          {:else}<p>正在观察周围。</p>{/each}
        </article>
      {/each}
    {:else if game.tab === '船讯' && harbor}
      <p>{harbor.ship} · {harbor.pier}</p>
      {#each [...harbor.events].reverse() as event}
        <div class="row">
          <Ship size={17} /><strong>{movements[event.kind]}</strong><small>
            {clock.format(event.at)}
          </small>
        </div>
      {/each}
    {:else if game.tab === '发现' && scene}
      {#each Object.entries(game.discoveries) as [id, entry]}
        <article>
          <h3><Star size={16} />{game.world.site(id)?.name}</h3>
          <p>{entry}</p>
        </article>
      {:else}<p>调查地标收集线索。从灯塔开始吧。</p>{/each}
      <h3>岛上近况</h3>
      {#each scene.facts as fact}
        <p><strong>{game.world.person(fact.actor)?.name ?? '旅人'}</strong>{fact.text}</p>
      {/each}
      <h3>营地储备</h3>
      <p>
        {materials
          .filter((k) => k !== 'crystal')
          .map((k) => goods[k] + ' × ' + scene.stores[k])
          .join(' · ')}
      </p>
    {/if}
  </div>
</dialog>

<style>
  dialog {
    position: fixed;
    inset: 0 0 0 auto;
    margin: 0;
    width: min(414px, 100vw);
    max-width: none;
    max-height: none;
    height: 100dvh;
    padding: 0 24px max(24px, env(safe-area-inset-bottom));
    background: #fcf4df;
    color: #183f40;
    border: none;
    box-shadow: -12px 0 40px #12324233;
    display: flex;
    flex-direction: column;
  }
  dialog::backdrop {
    background: #10293449;
  }
  header,
  nav,
  .row,
  .invitations,
  .cost,
  h3 {
    display: flex;
    align-items: center;
  }
  header {
    justify-content: space-between;
    padding: max(20px, env(safe-area-inset-top)) 0 10px;
  }
  h2 {
    font:
      400 2rem/1.4 'Ma Shan Zheng',
      serif;
    margin: 0;
  }
  h3 {
    margin: 15px 0 5px;
    gap: 8px;
    font-size: 1rem;
  }
  nav {
    border-bottom: 1px solid #d4cab0;
    justify-content: space-between;
  }
  nav button {
    padding: 12px 6px;
    border-bottom: 3px solid transparent;
    color: #566c65;
  }
  nav .current {
    color: #1a604e;
    border-color: currentColor;
    font-weight: 700;
  }
  .pages {
    min-height: 0;
    overflow-y: auto;
    margin: 0 -9px;
    padding: 7px 9px 20px;
  }
  p {
    font-size: 0.89rem;
    line-height: 1.72;
    color: #47605b;
    margin: 10px 0 12px;
  }
  .row {
    gap: 11px;
    width: 100%;
    text-align: left;
    min-height: 50px;
    border-bottom: 1px solid #174a3c19;
    font-size: 0.96rem;
  }
  .row strong {
    flex: 1;
  }
  button.row:hover,
  nav button:hover {
    color: #a34423;
  }
  small {
    font-size: 0.79rem;
    color: #556b63;
  }
  article {
    padding: 9px 0 16px;
    border-bottom: 1px solid #cfbf9e;
  }
  article .row {
    border: none;
  }
  article p {
    margin: 5px 0 8px;
  }
  .cost {
    gap: 18px;
    font-size: 0.86rem;
    color: #a3421d;
    font-weight: 600;
  }
  .invitations {
    gap: 8px;
    flex-wrap: wrap;
    margin-top: 12px;
  }
  .invitations button {
    background: #245455;
    color: #fffaeb;
    min-height: 39px;
    border-radius: 8px;
    padding: 0 10px;
    font-size: 0.84rem;
    gap: 5px;
  }
  details {
    padding: 9px 0;
    font-size: 0.88rem;
  }
  summary {
    cursor: pointer;
  }
  summary small {
    display: block;
    margin: 4px 0 0 15px;
  }
  .forecast {
    border-left: 2px solid #709980;
    margin: 9px 0 9px 16px;
  }
  .forecast p {
    margin-left: 10px;
  }
  .forecast strong {
    color: #245441;
  }
  details p {
    font-size: 0.81rem;
    margin-left: 16px;
  }
  [role='alert'] {
    color: #8f2e1d;
  }
</style>
