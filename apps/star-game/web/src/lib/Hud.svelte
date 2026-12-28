<script lang="ts">
  import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right';
  import BookOpen from '@lucide/svelte/icons/book-open';
  import CircleHelp from '@lucide/svelte/icons/circle-help';
  import Compass from '@lucide/svelte/icons/compass';
  import Gem from '@lucide/svelte/icons/gem';
  import Grape from '@lucide/svelte/icons/grape';
  import LampWallUp from '@lucide/svelte/icons/lamp-wall-up';
  import Map from '@lucide/svelte/icons/map';
  import Mountain from '@lucide/svelte/icons/mountain';
  import Navigation2 from '@lucide/svelte/icons/navigation-2';
  import Footprints from '@lucide/svelte/icons/footprints';
  import Users from '@lucide/svelte/icons/users';
  import Sailboat from '@lucide/svelte/icons/sailboat';
  import Ship from '@lucide/svelte/icons/ship';
  import TreePine from '@lucide/svelte/icons/tree-pine';
  import Zap from '@lucide/svelte/icons/zap';
  import type { Game } from './game.svelte';
  import { goods, materials } from './world.svelte';
  import Actions from './Actions.svelte';
  import Joystick from './Joystick.svelte';
  import Mark from './Mark.svelte';
  import Nearby from './Nearby.svelte';

  let { game }: { game: Game } = $props();
  const icons = { wood: TreePine, stone: Mountain, berries: Grape, crystal: Gem };
  const harbor = $derived(game.world.snapshot);
  const frame = $derived(game.frame);
  const nearby = $derived(game.link.nearby);
  const travelers = $derived(
    nearby.others.filter((p) => p.appearance === 'traveler' && p.actions.includes('approach'))
  );
  const slots = $derived(Math.max(1, 3 - game.residents.length));
  const composing = $derived(nearby.writing || !!game.participant || !!nearby.pending);
  const seconds = $derived(
    harbor?.nextArrival ? Math.max(0, Math.ceil((harbor.nextArrival - frame.time) / 1000)) : null
  );

  const heading = $derived(((Math.round((frame.direction * 180) / Math.PI) % 360) + 360) % 360);
  let help = $state(false);
</script>

<div class="hud" class:overview={frame.overview}>
  <section class="vitals" aria-label="玩家状态">
    <div class="crest"><Mark size={37} /></div>
    <div>
      <h2>{game.link.name}</h2>
      {#if game.pack}
        <div
          class="energy"
          role="meter"
          aria-label="体力"
          aria-valuenow={game.pack.energy}
          aria-valuemin="0"
          aria-valuemax="8"
        >
          <Zap size={14} fill="currentColor" />
          {#each Array(8) as _, i}<i class:charged={game.pack.energy > i}></i>{/each}
        </div>
      {/if}
    </div>
  </section>
  {#if game.pack}
    <button class="pack" aria-label="背包与发现" onclick={() => (game.tab = '发现')}>
      {#each materials as key}
        {@const Icon = icons[key]}
        <span aria-label={goods[key] + ' ' + game.pack.items[key]} title={goods[key]}>
          <Icon size={16} />{game.pack.items[key]}
        </span>
      {/each}
    </button>
  {/if}
  <button
    class="bearing"
    aria-label="重置视角"
    title="重置视角 R"
    onclick={() => game.realm?.view.reset()}
  >
    <span>{frame.point && frame.point.z < -17 ? '北岸遗迹' : '潮生岛'}</span>
    <span class="needle" style:transform={'rotate(' + heading + 'deg)'}>
      <Navigation2 fill="currentColor" size={17} />
    </span>
    <span>{['北', '西北', '西', '西南', '南', '东南', '东', '东北'][Math.round(heading / 45) % 8]}</span>
  </button>
  <div class="nav">
    <button
      class:active={frame.overview}
      aria-label={frame.overview ? '返回跟随视角' : '全岛视角'}
      onclick={() => game.map()}
      title="全岛视角 M"
    >
      <Map size={21} />
    </button>
    <button aria-label="航海旅记" onclick={() => (game.tab = '地点')} title="航海旅记 J">
      <BookOpen size={21} />
    </button>
    <a href="/" aria-label="Star Link" data-sveltekit-reload>Star Link <ArrowUpRight size={15} /></a>
  </div>
  {#if game.link.ac?.residents !== false}
    <button class="ship" aria-label="港口日志" title="查看船讯" onclick={() => (game.tab = '船讯')}>
      <Ship size={17} />{harbor?.ship} · {seconds === null ? '等待点灯' : seconds + ' 秒后靠岸'}
    </button>
  {/if}

  {#if frame.overview}
    <svg class="leaders" aria-hidden="true">
      {#each frame.labels as label (label.id)}
        <line x1={label.anchorX} y1={label.anchorY} x2={label.x} y2={label.y} />
        <circle cx={label.anchorX} cy={label.anchorY} r={label.person ? 3 : 2} />
      {/each}
    </svg>
    {#if frame.player}
      <span
        class="my-point"
        role="img"
        aria-label="我的位置"
        style:top={frame.player.y + 'px'}
        style:left={frame.player.x + 'px'}
      ></span>
    {/if}
  {/if}
  {#each frame.labels as label (label.id)}
    {@const person = nearby.actor(label.id)}
    <button
      class="tag"
      class:person={label.person}
      class:chosen={game.selection === label.id}
      style:top={label.y + 'px'}
      style:left={label.x + 'px'}
      onclick={() => game.go(label.id)}
    >
      {#if label.person}<i></i>{/if}{person ? nearby.label(person) : label.name}
    </button>
  {/each}
  {#if game.hint || game.link.error}
    <p class="toast" role="status">{game.link.error || game.hint}</p>
  {/if}
  {#if !composing}<Actions {game} />{/if}
  {#if !frame.overview}<Joystick {game} />{/if}
  <aside class="companions" aria-label="寻找同伴">
    {#each game.residents as person}
      <button
        class:chosen={game.selection === person.id}
        aria-label={'与' + person.name + '交谈'}
        onclick={() => game.go(person.id)}
      >
        <span>
          {#if person.id === 'keeper'}<LampWallUp size={20} />{:else}<Sailboat size={20} />{/if}
        </span>
        {person.name}
      </button>
    {/each}
    {#each travelers.slice(0, slots) as person (person.actor_id)}
      {@const name = nearby.label(person)}
      <button
        class:chosen={game.selection === person.actor_id}
        aria-label={person.actions.includes('filter') ? '与' + name + '交谈' : '走近' + name}
        title={'第三方 AC · ' + name}
        onclick={() => game.go(person.actor_id)}
      >
        <span><Footprints size={20} /></span>
        <b>{name}</b>
      </button>
    {/each}
    {#if travelers.length > slots}
      <button aria-label="全部同伴" onclick={() => (game.tab = '居民')}>
        <span><Users size={20} /></span>更多
      </button>
    {/if}
  </aside>
  <div class="keys">
    <button aria-label="操作帮助" onclick={() => (help = !help)}><CircleHelp size={19} /></button>
    <span><kbd>W A S D</kbd> 移动</span><span>拖动转向</span><span>滚轮拉远</span>
  </div>
  {#if help}
    <button class="help" onclick={() => (help = false)}>
      <Compass size={22} />点击地面行走，点击人物交谈。<br />
      按 E 互动，J 打开旅记，M 看全岛，R 回正。<br />
      手机上用摇杆移动，拖动转向，双指缩放。
    </button>
  {/if}
  {#if game.link.ac?.world && !frame.overview}
    <Nearby {game} />
  {/if}
</div>
