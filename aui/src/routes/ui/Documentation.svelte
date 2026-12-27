<script lang="ts">
  import { page } from '$app/state';
  import { goto } from '$app/navigation';

  import { onMount, type Snippet } from 'svelte';
  import PanelsTopLeft from '@lucide/svelte/icons/panels-top-left';
  import { interactiveModules, moduleHref } from '../docs/interactive/catalog.js';
  import LayoutGrid from '@lucide/svelte/icons/layout-grid';
  import TextCursorInput from '@lucide/svelte/icons/text-cursor-input';
  import ShieldCheck from '@lucide/svelte/icons/shield-check';
  import MessagesSquare from '@lucide/svelte/icons/messages-square';
  import ListChecks from '@lucide/svelte/icons/list-checks';
  import Sparkles from '@lucide/svelte/icons/sparkles';
  import Bot from '@lucide/svelte/icons/bot';
  import AudioLines from '@lucide/svelte/icons/audio-lines';
  import Droplets from '@lucide/svelte/icons/droplets';
  import Orbit from '@lucide/svelte/icons/orbit';
  import Images from '@lucide/svelte/icons/images';
  import Scan from '@lucide/svelte/icons/scan';
  import Blocks from '@lucide/svelte/icons/blocks';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import { components, componentSections, categories } from '../docs/registry.js';

  let { children }: { children: Snippet } = $props();
  const icons = {
    input: TextCursorInput,
    requests: ShieldCheck,
    results: MessagesSquare,
    tasks: ListChecks,
    personal: Sparkles,
    identity: Bot,
    voice: AudioLines,
    liquid: Droplets,
    surface: Orbit,
    image: Images,
    signals: Scan,
    showcase: Blocks
  };
  const sections = componentSections.map((section) => ({
    ...section,
    groups: section.groups.map((group) => ({ ...group, icon: icons[group.id] }))
  }));
  // Native links already work in server HTML. A select only navigates once
  // its change handler is attached.
  let interactive = $state(false);
  onMount(() => {
    interactive = true;
  });
  const chapters = [
    { title: '快速开始', href: '/guide' },
    { title: '主题与动效', href: '/guide#appearance' },
    { title: '动效设计', href: '/guide#motion' },
    { title: 'AI 交互模式', href: '/guide#patterns' },
    { title: 'Interactive UI', href: moduleHref('start') },
    { title: '任务生命周期', href: '/docs/lifecycle' },
    { title: '来源和范围', href: '/guide#sources' }
  ];
  const guide = $derived(page.route.id === '/guide' || page.route.id === '/docs/lifecycle');
  const chapter = $derived(
    page.route.id === '/docs/lifecycle'
      ? '/docs/lifecycle'
      : '/guide' + (import.meta.env.SSR ? '' : page.url.hash)
  );
  const current = $derived(components.find((c) => c.slug === page.params.component));
  let tree: HTMLDivElement;
  // A deeply nested selection must stay reachable in shorter viewports.
  $effect(() => {
    if (!current || !tree) return;
    const link = tree.querySelector<HTMLElement>('.items [aria-current="page"]');
    const parent = tree.parentElement;
    if (!link || !parent || !link.offsetHeight) return;
    const top = link.getBoundingClientRect().top - parent.getBoundingClientRect().top;
    if (top < 0 || top + link.offsetHeight > parent.clientHeight) {
      parent.scrollTop += top - parent.clientHeight / 2;
    }
  });
  const category = $derived(
    current?.group ?? categories.find((c) => c.id === page.url.searchParams.get('group'))?.id
  );
  const sdk = $derived(page.route.id?.startsWith('/docs/interactive/'));
  const selected = $derived(
    guide ? chapter : sdk ? page.url.pathname : category ? '/docs?group=' + category : '/docs'
  );
</script>

<div class="docs">
  <nav aria-label={guide ? '指南目录' : '文档分类'}>
    <div class="tree" bind:this={tree}>
      {#if guide}
        <h2>使用指南</h2>
        {#each chapters as item}
          <a href={item.href} aria-current={selected === item.href ? 'location' : undefined}>
            {item.title}
          </a>
        {/each}
      {:else}
        <a href="/docs" aria-current={!category && !sdk ? 'page' : undefined}>
          <LayoutGrid size={16} />组件总览<small>{components.length}</small>
        </a>
        <a href={moduleHref('start')} aria-current={sdk ? 'location' : undefined}>
          <PanelsTopLeft size={16} />Interactive UI<small>SDK</small>
        </a>
        {#if sdk}
          <div class="items">
            {#each interactiveModules as item}
              <a
                href={moduleHref(item.id)}
                aria-current={selected === moduleHref(item.id) ? 'page' : undefined}
              >
                {item.title}
              </a>
            {/each}
          </div>
        {/if}
        {#each sections as section}
          <h2>{section.title}</h2>
          {#each section.groups as group}
            <a
              href={'/docs?group=' + group.id}
              aria-current={category === group.id ? 'location' : undefined}
            >
              <group.icon size={16} strokeWidth={1.7} />{group.title}<small>{group.items.length}</small>
            </a>
            {#if current?.group === group.id}
              <div class="items">
                {#each group.items as item}
                  <a
                    href={'/docs/' + item.slug}
                    aria-current={current.name === item.name ? 'page' : undefined}
                  >
                    {item.name}
                  </a>
                {/each}
              </div>
            {/if}
          {/each}
        {/each}
      {/if}
    </div>
    <label>
      <select
        aria-label={guide ? '指南目录' : '组件分类'}
        value={selected}
        disabled={!interactive}
        onchange={(e) => goto(e.currentTarget.value)}
      >
        {#if guide}
          {#each chapters as item}<option value={item.href}>{item.title}</option>{/each}
        {:else}
          <option value="/docs">组件总览 · {components.length}</option>
          <optgroup label="Interactive UI">
            {#each interactiveModules as item}
              <option value={moduleHref(item.id)}>{item.title}</option>
            {/each}
          </optgroup>
          {#each sections as section}
            <optgroup label={section.title}>
              {#each section.groups as group}<option value={'/docs?group=' + group.id}>
                  {group.title} · {group.items.length}
                </option>{/each}
            </optgroup>
          {/each}
        {/if}
      </select>
      <ChevronDown size={16} />
    </label>
  </nav>
  <div class="content">{@render children()}</div>
</div>

<style>
  .docs {
    display: grid;
    grid-template-columns: 206px minmax(0, 1fr);
    align-items: start;
    gap: clamp(32px, 4.4vw, 68px);
  }
  nav {
    position: sticky;
    top: 24px;
    max-height: calc(100dvh - 48px);
    overflow: auto;
    scrollbar-width: thin;
    scrollbar-color: var(--line) transparent;
    padding: 4px;
  }
  .content {
    min-width: 0;
  }
  .tree {
    display: grid;
    row-gap: 2px;
  }
  h2 {
    font-size: 12px;
    margin: 23px 11px 7px;
    color: var(--muted);
    font-weight: 540;
    letter-spacing: 0;
  }
  h2:first-child {
    margin-top: 5px;
  }
  a {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 9px 11px;
    font-size: 14px;
    color: var(--label);
    border-radius: var(--ui-radius);
    line-height: 20px;
  }
  a:hover {
    background: var(--card);
    color: var(--text);
  }
  a[aria-current] {
    background: var(--tile);
    color: var(--text);
    font-weight: 560;
  }
  a[aria-current] :global(svg) {
    color: var(--ui-highlight);
  }
  a:focus-visible {
    outline-offset: -2px;
  }
  small {
    font-size: 12px;
    font-weight: 430;
    color: var(--muted);
    margin-left: auto;
    font-variant-numeric: tabular-nums;
  }
  .items {
    margin: 4px 0 8px 18px;
    padding-left: 12px;
    border-left: 1px solid var(--line);
  }
  .items a {
    font-size: 13px;
    padding: 6px 0 6px 7px;
    overflow-wrap: anywhere;
    color: var(--muted);
  }
  .items [aria-current] {
    color: var(--ui-highlight);
    background: transparent;
  }
  label {
    display: none;
  }
  @media (max-width: 915px) {
    .docs {
      display: block;
    }
    nav {
      position: static;
      overflow: visible;
      max-height: none;
      padding: 0;
      margin-bottom: 24px;
    }
    .tree {
      display: none;
    }
    label {
      position: relative;
      display: flex;
      align-items: center;
    }
    label :global(svg) {
      pointer-events: none;
      position: absolute;
      right: 12px;
      color: var(--muted);
    }
    select {
      appearance: none;
      width: 100%;
      height: 40px;
      padding: 0 36px 0 13px;
      font-size: 14px;
      font-weight: 500;
      border: 1px solid var(--line);
      background: var(--card);
      border-radius: var(--ui-radius);
      cursor: pointer;
    }
  }
</style>
