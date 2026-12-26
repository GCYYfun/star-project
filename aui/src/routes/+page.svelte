<script lang="ts">
  import Search from '@lucide/svelte/icons/search';
  import X from '@lucide/svelte/icons/x';
  import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right';
  import { catalog } from './catalog.js';
  import { usePreferences } from './preferences.svelte.js';
  import Mark from './Mark.svelte';
  import Thumbnail from './Thumbnail.svelte';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();
  const prefs = usePreferences();
  const filters = [
    ['all', '全部'],
    ['effect', '动效组件'],
    ['model', '模型界面']
  ] as const;
  const query = $derived(prefs.query.trim().toLowerCase().replace(/[\s-]/g, ''));
  const list = $derived(
    catalog.filter(
      (item) =>
        (prefs.kind === 'all' || item.kind === prefs.kind) &&
        (item.name + item.hint + item.slug).toLowerCase().replace(/[\s-]/g, '').includes(query)
    )
  );
  let input: HTMLInputElement;
  function shortcut(event: KeyboardEvent) {
    if (
      event.key === '/' &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      event.target !== input
    ) {
      event.preventDefault();
      input.focus();
    }
    if (event.key === 'Escape' && event.target === input) {
      prefs.query = '';
      input.blur();
    }
  }
</script>

<svelte:head><title>AUI · Svelte 组件库</title></svelte:head>
<svelte:window onkeydown={shortcut} />
<section aria-labelledby="heading">
  <div class="title">
    <h1 id="heading">组件库</h1>
    <span aria-label={list.length + ' 项'}>{list.length}</span>
    <a href="/guide#patterns">AI 交互模式<ArrowUpRight size={15} /></a>
  </div>
  <div class="toolbar">
    <div class="filters" role="group" aria-label="组件分类">
      {#each filters as [key, label]}
        <button aria-pressed={prefs.kind === key} onclick={() => (prefs.kind = key)}>{label}</button>
      {/each}
    </div>
    <div class="query">
      <Search size={16} aria-hidden="true" />
      <input
        type="search"
        aria-label="搜索组件"
        placeholder="搜索组件"
        bind:value={prefs.query}
        bind:this={input}
      />
      {#if prefs.query}
        <button
          aria-label="清空搜索"
          onclick={() => {
            prefs.query = '';
            input.focus();
          }}
        >
          <X size={15} />
        </button>
      {:else}<kbd>/</kbd>{/if}
    </div>
  </div>

  <div class="catalog">
    {#each list as item (item.slug)}
      <article>
        <div class="art" inert aria-hidden="true">
          <Thumbnail slug={item.slug} initial={data.first[item.slug]} />
          {#if item.kind === 'model'}<span>模拟输入</span>{/if}
        </div>
        <div class="caption">
          <Mark slug={item.slug} />
          <div class="info">
            <h2><a href={'/' + item.slug} data-card={item.slug}>{item.name}</a></h2>
            <p>{item.hint}</p>
          </div>
          <ArrowUpRight size={17} strokeWidth={1.8} />
        </div>
      </article>
    {:else}
      <div class="empty" role="status">
        <Search size={28} />
        <h2>没有匹配的组件</h2>
        <button
          class="small-btn"
          onclick={() => {
            prefs.query = '';
            prefs.kind = 'all';
          }}
        >
          查看全部组件
        </button>
      </div>
    {/each}
  </div>
</section>

<style>
  .title,
  .toolbar,
  .filters,
  .query,
  .query button,
  .caption,
  .art,
  .empty {
    display: flex;
    align-items: center;
  }
  .title {
    gap: 11px;
  }
  .title a {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    margin-inline-start: auto;
    min-height: 36px;
    font-size: 14px;
    color: var(--muted);
  }
  .title a:hover {
    color: var(--text);
  }
  .title span {
    font-size: 13px;
    font-weight: 520;
    font-variant-numeric: tabular-nums;
    padding: 2px 8px;
    color: var(--muted);
    border-radius: 8px;
    background: var(--tile);
  }
  .toolbar {
    justify-content: space-between;
    margin: 24px 0 22px;
    gap: 12px;
  }
  .filters {
    gap: 5px;
  }
  .filters button {
    font-size: 14px;
    color: var(--muted);
    border-radius: 9px;
    min-height: 36px;
    padding: 0 15px;
    font-weight: 500;
    white-space: nowrap;
  }
  .filters button[aria-pressed='true'] {
    color: var(--text);
    background: var(--hover);
  }
  .filters button:hover {
    color: var(--text);
  }
  .query {
    display: flex;
    gap: 9px;
    color: var(--muted);
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 11px;
    padding: 0 10px 0 13px;
    height: 39px;
  }
  .query:focus-within {
    border-color: var(--subtle);
  }
  .query button {
    color: var(--muted);
    width: 20px;
    justify-content: center;
  }
  input {
    width: 156px;
    font-size: 13px;
    outline: none;
    background: none;
    border: none;
    color: var(--text);
    padding: 0;
  }
  input::placeholder {
    color: var(--subtle);
  }
  input::-webkit-search-cancel-button {
    appearance: none;
  }
  kbd {
    display: grid;
    place-items: center;
    width: 20px;
    height: 21px;
    font-size: 12px;
    line-height: 1;
    border: 1px solid var(--line);
    color: var(--muted);
    border-radius: 5px;
  }
  .catalog {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 20px;
  }
  article {
    position: relative;
    padding: 11px 11px 0;
    background: var(--card);
    border-radius: 23px;
    border: 1px solid var(--stroke);
    box-shadow: inset 0 1px 0 #ffffff03;
    transition: border-color 0.2s;
  }
  article:hover {
    border-color: var(--subtle);
  }
  .art {
    justify-content: center;
    position: relative;
    isolation: isolate;
    aspect-ratio: 1.29;
    width: 100%;
    overflow: hidden;
    border-radius: 14px;
    background: var(--stage);
    border: 1px solid var(--stroke);
  }
  .art > span {
    position: absolute;
    top: 12px;
    left: 14px;
    color: var(--muted);
    font-size: 11px;
    letter-spacing: 0.25px;
  }
  .caption {
    padding: 15px 5px 17px;
    gap: 12px;
  }
  .caption :global(> svg) {
    margin-left: auto;
    flex: none;
    color: var(--subtle);
    transition: transform 0.18s;
  }
  article:hover .caption :global(> svg) {
    color: var(--text);
    transform: translate(1px, -1px);
  }
  .info {
    min-width: 0;
  }
  h2 {
    font-size: 16px;
    font-weight: 550;
    letter-spacing: -0.3px;
    white-space: nowrap;
  }
  article a::after {
    content: '';
    position: absolute;
    inset: 0;
    z-index: 2;
    border-radius: 23px;
  }
  article a:focus-visible {
    outline: none;
  }
  article a:focus-visible::after {
    outline: 2px solid var(--accent);
    outline-offset: 3px;
  }
  p {
    color: var(--muted);
    margin-top: 2px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: 13px;
  }
  .empty {
    grid-column: 1/-1;
    justify-content: center;
    flex-direction: column;
    height: 320px;
    gap: 16px;
    color: var(--muted);
  }
  @media (max-width: 1020px) {
    .catalog {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .art {
      aspect-ratio: 1.45;
    }
  }
  @media (max-width: 735px) {
    .catalog {
      gap: 14px;
    }
    .art {
      aspect-ratio: 1.23;
    }
    .caption {
      gap: 9px;
      padding-inline: 1px;
    }
  }
  @media (max-width: 650px) {
    .catalog {
      grid-template-columns: 1fr;
      gap: 18px;
    }
    .art {
      aspect-ratio: 1.38;
    }
    .toolbar {
      margin: 22px 0 17px;
      align-items: stretch;
      flex-direction: column-reverse;
      gap: 15px;
    }
    .query input {
      flex: 1;
    }
    .query kbd {
      display: none;
    }
    .filters button {
      padding-inline: 13px;
      font-size: 13px;
      min-height: 33px;
    }
    .caption {
      padding-inline: 5px;
    }
  }
</style>
