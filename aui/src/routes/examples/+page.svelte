<script lang="ts">
  import { goto } from '$app/navigation';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import { page } from '$app/state';
  import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
  import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right';
  import Scenario from './Scenario.svelte';
  import RelatedLinks from '../ui/RelatedLinks.svelte';
  import { agentCatalog } from '../catalog.js';
  import { components, familyHref } from '../docs/registry.js';
  import { scenes, sceneIds, sceneParts, interactiveScenes, taskScenes } from '../chat/scenes.js';
  let run = $state(0);
  const id = $derived(sceneIds.find((item) => item === page.url.searchParams.get('demo')) ?? 'meeting');
  const active = $derived(scenes[id]);
  const interactive = $derived(interactiveScenes.includes(id));
  const delayedDelivery = $derived(
    id === 'meeting' && page.url.searchParams.get('delivery') === 'delayed'
  );
  const links = $derived(
    sceneParts[id].map(([name, preset]) => {
      const doc = components.find((c) => c.name === name)!;
      const family = agentCatalog.find((f) => f.slug === doc.demo)!;
      const selected = delayedDelivery && name === 'ActionRequest' ? 'delayed' : preset;
      return {
        label: doc.label,
        href: familyHref(family, doc) + (selected ? '&preset=' + selected : '')
      };
    })
  );
</script>

<svelte:head><title>交互示例 · AUI</title></svelte:head>
<article>
  <h1>交互示例</h1>
  <nav aria-label="选择场景">
    {#each taskScenes as item}
      <a
        href={'/examples?demo=' + item}
        data-sveltekit-reset="false"
        aria-current={item === id ? 'page' : undefined}
      >
        {scenes[item].title}
      </a>
    {/each}
    <label class={{ active: interactive }}>
      <select
        aria-label="交互回答示例"
        value={interactive ? id : ''}
        onchange={(event) => goto('/examples?demo=' + event.currentTarget.value)}
      >
        <option value="" disabled>交互回答</option>
        {#each interactiveScenes as item}
          <option value={item}>{scenes[item].title}</option>
        {/each}
      </select>
      <ChevronDown size={14} />
    </label>
  </nav>
  <section aria-label={active.title}>
    <div class="bar">
      <span>本地模拟</span>
      <button type="button" onclick={() => run++}><RotateCcw size={14} />重新开始</button>
      <a href={'/chat?demo=' + id + (delayedDelivery ? '&delivery=delayed' : '')}>
        在 Chat 中体验<ArrowUpRight size={15} />
      </a>
    </div>
    <div class="scene" data-scene={id}>
      {#key id + run + delayedDelivery}<Scenario scene={id} {delayedDelivery} />{/key}
    </div>
  </section>
  <p>{delayedDelivery ? '发送结果延迟时，可以核对原邀请的状态，避免重复发送。' : active.description}</p>
  <RelatedLinks title="用到的组件" {links} />
</article>

<style>
  article {
    max-width: 850px;
    margin: auto;
  }
  nav,
  .bar,
  a,
  button {
    display: flex;
    align-items: center;
  }
  nav {
    gap: clamp(12px, 3vw, 24px);
    overflow-x: auto;
    scrollbar-width: thin;
    margin: 28px 0 20px;
    border-bottom: 1px solid var(--line);
  }
  a,
  button {
    gap: 6px;
    color: var(--muted);
    font-size: 14px;
    white-space: nowrap;
  }
  nav a,
  nav label {
    padding-bottom: 12px;
    margin-bottom: 0;
    border-bottom: 2px solid transparent;
  }
  nav label {
    position: relative;
    color: var(--muted);
    font-size: 14px;
    line-height: 1.5;
  }
  nav select {
    color: inherit;
    font: inherit;
    background: transparent;
    appearance: none;
    border: none;
    width: 100%;
    padding: 0 18px 0 0;
    cursor: pointer;
  }
  nav label :global(svg) {
    position: absolute;
    pointer-events: none;
    top: 4px;
    right: 0;
  }
  nav label:hover,
  nav label.active,
  a:hover,
  button:hover,
  a[aria-current] {
    color: var(--text);
  }
  nav label.active,
  a[aria-current] {
    border-color: var(--text);
  }
  section {
    border: 1px solid var(--line);
    background: var(--stage);
    border-radius: 20px;
  }
  .bar {
    gap: 20px;
    flex-wrap: wrap;
    border-bottom: 1px solid var(--stroke);
    padding: 10px 22px;
    color: var(--muted);
    background: var(--card);
    border-radius: 20px 20px 0 0;
    font-size: 13px;
  }
  .bar span {
    margin-right: auto;
  }
  .bar button,
  .bar a {
    font-size: 13px;
    min-height: 32px;
  }
  .scene {
    padding: 28px clamp(15px, 4vw, 52px);
    min-height: 300px;
  }
  p {
    color: var(--muted);
    font-size: 14px;
    margin-top: 18px;
    line-height: 1.75;
  }
  @media (max-width: 580px) {
    nav {
      display: grid;
      grid-template-columns: 1fr 1fr auto;
      gap: 12px 6px;
    }
    nav a,
    nav label {
      font-size: 13px;
      justify-self: start;
      padding-bottom: 6px;
    }
    nav select {
      padding-right: 15px;
    }
    .bar {
      padding: 7px 12px;
      gap: 8px;
      font-size: 12px;
    }
    .bar button,
    .bar a {
      font-size: 12px;
      gap: 4px;
    }
  }
</style>
