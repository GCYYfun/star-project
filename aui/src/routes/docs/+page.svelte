<script lang="ts">
  import { afterNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import Search from '@lucide/svelte/icons/search';
  import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import X from '@lucide/svelte/icons/x';
  import { categories, searchComponents } from './registry.js';
  import Preview from './Preview.svelte';

  const group = $derived(categories.find((g) => g.id === page.url.searchParams.get('group')));
  let input: HTMLInputElement;
  let query = $state('');
  afterNavigate(({ from, to }) => {
    if (from?.url.searchParams.get('group') !== to?.url.searchParams.get('group')) query = '';
  });
  const matches = $derived(searchComponents(query));
  const sections = $derived(
    (group ? [group] : categories)
      .map((section) => ({ ...section, items: section.items.filter((c) => matches.includes(c)) }))
      .filter((s) => s.items.length)
  );
  const count = $derived(sections.reduce((n, s) => n + s.items.length, 0));

  function shortcut(event: KeyboardEvent) {
    if (
      event.key === '/' &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      document.activeElement !== input
    ) {
      event.preventDefault();
      input.focus();
    }
  }
  function clear() {
    query = '';
    input.focus();
  }
</script>

<svelte:head><title>{group?.title ?? '组件总览'} · AUI 开发文档</title></svelte:head>
<svelte:window onkeydown={shortcut} />
<div class="top">
  <div>
    <h1>{group?.title ?? '组件总览'}</h1>
    <p role="status">
      {query.trim() ? '匹配到 ' : ''}{count} 个组件{group ? '' : ' · ' + sections.length + ' 个分类'}
    </p>
  </div>
  <div class="search">
    <Search size={17} />
    <input
      bind:this={input}
      type="search"
      aria-label="搜索组件"
      placeholder="搜索组件名称"
      bind:value={query}
      onkeydown={(event) => {
        if (event.key === 'Escape') clear();
      }}
    />
    {#if query}<button type="button" aria-label="清空搜索" onclick={clear}>
        <X size={15} />
      </button>{:else}<kbd>/</kbd>{/if}
  </div>
</div>
{#each sections as section (section.id)}
  <section>
    {#if !group}
      <h2><a href={'/docs?group=' + section.id}>{section.title}<ChevronRight size={16} /></a></h2>
    {/if}
    <div class={['grid', { agent: section.id === 'agent' }]}>
      {#each section.items as item (item.name)}
        <article>
          <Preview entry={item} />
          <a class="caption" data-component={item.name} href={'/docs/' + item.slug}>
            <div>
              <h3>{item.name}</h3>
              <span>{item.label}</span>
            </div>
            <ArrowUpRight size={17} />
          </a>
        </article>
      {/each}
    </div>
  </section>
{:else}
  <div class="empty">
    <h2>没有匹配的组件</h2>
    {#if group}<a class="small-btn" href="/docs">查看全部分类</a>{:else}<button
        class="small-btn"
        onclick={clear}
      >
        清空搜索
      </button>{/if}
  </div>
{/each}

<style>
  .top,
  .caption,
  .search,
  h2 a,
  button {
    display: flex;
    align-items: center;
  }
  .top,
  .caption {
    justify-content: space-between;
  }
  .top {
    gap: 22px;
    flex-wrap: wrap;
    margin-bottom: 34px;
  }
  p {
    color: var(--muted);
    margin-top: 9px;
    font-size: 14px;
    font-variant-numeric: tabular-nums;
  }
  .search {
    background: var(--card);
    border: 1px solid var(--line);
    width: min(100%, 270px);
    height: 42px;
    border-radius: 12px;
    gap: 10px;
    padding-inline: 13px 10px;
    color: var(--muted);
  }
  .search:focus-within {
    border-color: var(--subtle);
  }
  input {
    font-size: 14px;
    background: none;
    color: var(--text);
    outline: 0;
    border: 0;
    flex: 1;
    min-width: 0;
    padding: 0;
  }
  input::-webkit-search-cancel-button {
    display: none;
  }
  input::placeholder {
    color: var(--subtle);
  }
  kbd,
  button[aria-label] {
    height: 22px;
    width: 22px;
    display: grid;
    place-items: center;
  }
  kbd {
    font-size: 12px;
    color: var(--muted);
    border: 1px solid var(--line);
    border-radius: 5px;
  }
  section + section {
    margin-top: 38px;
  }
  h2 a {
    gap: 5px;
    width: fit-content;
    margin-bottom: 14px;
  }
  h2 a :global(svg) {
    color: var(--muted);
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 16px;
  }
  .grid.agent {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  article {
    position: relative;
    overflow: hidden;
    display: block;
    min-width: 0;
    border-radius: 17px;
    border: 1px solid var(--stroke);
    transition: border-color 0.18s;
  }
  .caption::after {
    content: '';
    position: absolute;
    inset: 0;
  }
  article:has(:focus-visible) {
    outline: 2px solid #85afff;
    outline-offset: 4px;
  }
  .caption:focus-visible {
    outline: none;
  }
  article:hover {
    border-color: var(--subtle);
  }
  .caption {
    padding: 14px 17px;
    gap: 5px;
    color: var(--muted);
  }
  .caption > div {
    min-width: 0;
  }
  .caption :global(svg) {
    flex-shrink: 0;
    transition: transform 0.2s;
  }
  h3 {
    font-size: 15px;
    color: var(--text);
    line-height: 1.42;
    letter-spacing: -0.28px;
    font-weight: 565;
    overflow-wrap: anywhere;
  }
  span {
    font-size: 13px;
  }
  .empty {
    text-align: center;
    padding: 90px 0;
  }
  .empty h2 {
    margin-bottom: 18px;
  }
  @media (prefers-reduced-motion: no-preference) {
    article:hover .caption :global(svg) {
      transform: translate(2px, -2px);
      color: var(--text);
    }
  }
  @media (max-width: 1130px) {
    .grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @media (max-width: 650px) {
    .grid,
    .grid.agent {
      grid-template-columns: minmax(0, 1fr);
    }
    .search {
      width: 100%;
    }
    .top {
      gap: 17px;
      margin-bottom: 26px;
    }
    input {
      font-size: 16px;
    }
  }
</style>
